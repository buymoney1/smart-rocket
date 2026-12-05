
#include <Arduino.h>
#include <SPI.h>
#include <NimBLEDevice.h>
#include <math.h>

// ============================================================
// TTSWING - ESP32-C3 Super Mini + BMI160
//
// SPI:
// GPIO 4 = CS
// GPIO 5 = MISO / SDO
// GPIO 6 = SCK
// GPIO 7 = MOSI / SDI
//
// Sensor:
// Accelerometer: +/-16g
// Gyroscope: +/-2000 dps
// ODR: 200Hz
// Sampling: 200Hz
//
// BLE PACKET: 16 BYTES
// uint32 timestamp_ms
// int16 ax, ay, az
// int16 gx, gy, gz
// ============================================================


// ==================== PIN CONFIG ====================

constexpr int PIN_SCK  = 6;
constexpr int PIN_MISO = 5;
constexpr int PIN_MOSI = 7;
constexpr int PIN_CS   = 4;


// ==================== BMI160 REGISTERS ====================

constexpr uint8_t REG_CHIP_ID    = 0x00;
constexpr uint8_t REG_ERR        = 0x02;
constexpr uint8_t REG_PMU_STATUS = 0x03;

constexpr uint8_t REG_GYR_DATA   = 0x0C;
constexpr uint8_t REG_ACC_DATA   = 0x12;

constexpr uint8_t REG_ACC_CONF   = 0x40;
constexpr uint8_t REG_ACC_RANGE  = 0x41;
constexpr uint8_t REG_GYR_CONF   = 0x42;
constexpr uint8_t REG_GYR_RANGE  = 0x43;

constexpr uint8_t REG_CMD        = 0x7E;
constexpr uint8_t REG_SPI_DUMMY  = 0x7F;


// ==================== BMI160 COMMANDS ====================

constexpr uint8_t BMI160_EXPECTED_ID = 0xD1;

constexpr uint8_t CMD_SOFT_RESET = 0xB6;
constexpr uint8_t CMD_ACC_NORMAL = 0x11;
constexpr uint8_t CMD_GYR_NORMAL = 0x15;


// ==================== SENSOR CONFIGURATION ====================

// ODR = 200Hz, BWP = normal
constexpr uint8_t ACC_CONF_VALUE = 0x29;
constexpr uint8_t GYR_CONF_VALUE = 0x29;

// Accelerometer +/-16g
constexpr uint8_t ACC_RANGE_VALUE = 0x0C;

// Gyroscope +/-2000 dps
constexpr uint8_t GYR_RANGE_VALUE = 0x00;

// Sensitivity
constexpr float ACC_LSB_PER_G = 2048.0f;
constexpr float GYR_LSB_PER_DPS = 16.4f;

// Sampling
constexpr uint32_t SAMPLE_RATE_HZ = 200;
constexpr uint32_t SAMPLE_INTERVAL_US =
    1000000UL / SAMPLE_RATE_HZ;


// ==================== SPI CONFIGURATION ====================

SPISettings bmi160SpiSettings(
    1000000,
    MSBFIRST,
    SPI_MODE0
);


// ==================== BLE CONFIGURATION ====================

static constexpr char DEVICE_NAME[] = "SmartTT_Racket";

static constexpr char SERVICE_UUID[] =
    "4fafc201-1fb5-459e-8fcc-c5c9c331914b";

static constexpr char CHARACTERISTIC_UUID[] =
    "beb5483e-36e1-4688-b7f5-ea07361b26a8";

// Battery telemetry characteristic (separate from the IMU packet).
// The 16-byte IMU protocol is unchanged. See lib/battery.ts on the client.
static constexpr char BATTERY_CHARACTERISTIC_UUID[] =
    "beb5483f-36e1-4688-b7f5-ea07361b26a8";


// ==================== BATTERY MEASUREMENT CONFIG ====================
// IMPORTANT: The board schematic / battery wiring is NOT documented yet.
// Set BATTERY_MEASUREMENT_ENABLED to 1 ONLY after confirming:
//   - the ADC GPIO actually wired to the battery-divider midpoint,
//   - the divider ratio (R1/R2),
//   - the real battery chemistry / nominal voltage.
// Until then the firmware reports an INVALID battery packet (flags bit0 = 0)
// so the app shows "Unavailable" instead of a fabricated value.

#define BATTERY_MEASUREMENT_ENABLED 0

// ESP32-C3 ADC1 channels are GPIO0..GPIO4. GPIO4..GPIO7 are already used by SPI,
// so a battery tap must be on GPIO0..GPIO3. This placeholder MUST be confirmed
// from the schematic before enabling measurement.
static constexpr int PIN_BATTERY_ADC = 0;

// Voltage-divider ratio: battery_mv = adc_pin_mv * BATTERY_DIVIDER_RATIO.
// Example: R1 = R2 = 100k halves the voltage, so ratio = 2.0. CONFIRM on hardware.
static constexpr float BATTERY_DIVIDER_RATIO = 2.0f;

// Battery chemistry limits (millivolts). Assumed single-cell Li-ion/LiPo.
static constexpr uint16_t BATTERY_FULL_MV = 4200;
static constexpr uint16_t BATTERY_EMPTY_MV = 3000;

NimBLECharacteristic* imuCharacteristic = nullptr;
NimBLECharacteristic* batteryCharacteristic = nullptr;

volatile bool deviceConnected = false;
volatile bool advertisingRestartRequired = false;

uint32_t disconnectTimestampMs = 0;


// ==================== SENSOR STATE ====================

bool sensorReady = false;
bool gyroCalibrated = false;

float gyroBiasX = 0.0f;
float gyroBiasY = 0.0f;
float gyroBiasZ = 0.0f;

uint32_t totalSamples = 0;
uint32_t totalNotifications = 0;
uint32_t schedulerMissedSamples = 0;


// ==================== BLE PACKET ====================

// Preserve the original 16-byte protocol.
// Do not change this format without updating Next.js.

struct __attribute__((packed)) ImuPacket {

    uint32_t timestamp_ms;

    int16_t ax;
    int16_t ay;
    int16_t az;

    int16_t gx;
    int16_t gy;
    int16_t gz;
};

static_assert(
    sizeof(ImuPacket) == 16,
    "BLE packet must be exactly 16 bytes"
);


// Battery telemetry packet (8 bytes). Must match lib/battery.ts on the client.
//   offset 0..3  timestamp_ms  uint32
//   offset 4..5  battery_mv    uint16
//   offset 6     percent       uint8  (0..100, or 0xFF when unknown)
//   offset 7     flags         uint8  (bit0 = voltageValid, bit1 = charging)
struct __attribute__((packed)) BatteryPacket {

    uint32_t timestamp_ms;

    uint16_t battery_mv;

    uint8_t percent;

    uint8_t flags;
};

static_assert(
    sizeof(BatteryPacket) == 8,
    "Battery packet must be exactly 8 bytes"
);


// ==================== RAW SENSOR DATA ====================

struct RawImuData {

    int16_t ax;
    int16_t ay;
    int16_t az;

    int16_t gx;
    int16_t gy;
    int16_t gz;
};


// ==================== BLE CALLBACKS ====================

class RacketBleCallbacks : public NimBLEServerCallbacks {

    void onConnect(
        NimBLEServer* server,
        NimBLEConnInfo& connInfo
    ) override {

        deviceConnected = true;
        advertisingRestartRequired = false;

        Serial.println("[BLE] Client connected");
    }

    void onDisconnect(
        NimBLEServer* server,
        NimBLEConnInfo& connInfo,
        int reason
    ) override {

        deviceConnected = false;

        disconnectTimestampMs = millis();

        advertisingRestartRequired = true;

        Serial.printf(
            "[BLE] Disconnected. Reason: %d\n",
            reason
        );
    }
};


// ==================== SPI LOW LEVEL ====================

void bmi160WriteReg(uint8_t reg, uint8_t value) {

    SPI.beginTransaction(bmi160SpiSettings);

    digitalWrite(PIN_CS, LOW);

    SPI.transfer(reg & 0x7F);
    SPI.transfer(value);

    digitalWrite(PIN_CS, HIGH);

    SPI.endTransaction();
}


uint8_t bmi160ReadReg(uint8_t reg) {

    SPI.beginTransaction(bmi160SpiSettings);

    digitalWrite(PIN_CS, LOW);

    SPI.transfer(reg | 0x80);

    // One dummy byte is required to receive the register value.
    const uint8_t value = SPI.transfer(0x00);

    digitalWrite(PIN_CS, HIGH);

    SPI.endTransaction();

    return value;
}


void bmi160ReadBurst(
    uint8_t startReg,
    uint8_t* buffer,
    size_t length
) {

    SPI.beginTransaction(bmi160SpiSettings);

    digitalWrite(PIN_CS, LOW);

    SPI.transfer(startReg | 0x80);

    for (size_t i = 0; i < length; i++) {

        buffer[i] = SPI.transfer(0x00);
    }

    digitalWrite(PIN_CS, HIGH);

    SPI.endTransaction();
}


// ==================== BYTE CONVERSION ====================

static inline int16_t readInt16LE(const uint8_t* data) {

    uint16_t value =
        static_cast<uint16_t>(data[0]) |
        (static_cast<uint16_t>(data[1]) << 8);

    return static_cast<int16_t>(value);
}


static inline int16_t clampInt16(float value) {

    if (value > 32767.0f) {
        return 32767;
    }

    if (value < -32768.0f) {
        return -32768;
    }

    return static_cast<int16_t>(value);
}


// ==================== SPI MODE RECOVERY ====================

void bmi160EnableSPI() {

    // A dummy read from 0x7F switches BMI160 to SPI mode.
    // This must also be done after a soft reset.

    digitalWrite(PIN_CS, HIGH);
    delayMicroseconds(10);

    bmi160ReadReg(REG_SPI_DUMMY);

    delay(2);
}


// ==================== SENSOR RESET ====================

bool bmi160SoftReset() {

    Serial.println("[BMI160] Preparing SPI interface...");

    bmi160EnableSPI();

    uint8_t chipId = bmi160ReadReg(REG_CHIP_ID);

    Serial.printf(
        "[BMI160] Chip ID before reset: 0x%02X\n",
        chipId
    );

    if (chipId != BMI160_EXPECTED_ID) {

        Serial.println("[ERROR] Invalid Chip ID before reset");

        return false;
    }

    Serial.println("[BMI160] Sending soft reset command...");

    bmi160WriteReg(
        REG_CMD,
        CMD_SOFT_RESET
    );

    // Allow reset and reboot.
    delay(10);

    // IMPORTANT:
    // The soft reset returns the primary interface to its
    // initial state. Re-enable SPI before accessing registers.

    Serial.println("[BMI160] Re-enabling SPI after reset...");

    bmi160EnableSPI();

    delay(2);

    chipId = bmi160ReadReg(REG_CHIP_ID);

    Serial.printf(
        "[BMI160] Chip ID after reset: 0x%02X\n",
        chipId
    );

    if (chipId != BMI160_EXPECTED_ID) {

        Serial.println("[ERROR] BMI160 reset/recovery failed");

        return false;
    }

    Serial.println("[BMI160] Soft reset successful");

    return true;
}


// ==================== SENSOR DATA READING ====================

bool readRawImu(RawImuData& data) {

    if (!sensorReady) {
        return false;
    }

    // BMI160 data registers are contiguous:
    // 0x0C - GYR X/Y/Z
    // 0x12 - ACC X/Y/Z

    uint8_t buffer[12] = {0};

    bmi160ReadBurst(
        REG_GYR_DATA,
        buffer,
        sizeof(buffer)
    );

    data.gx = readInt16LE(&buffer[0]);
    data.gy = readInt16LE(&buffer[2]);
    data.gz = readInt16LE(&buffer[4]);

    data.ax = readInt16LE(&buffer[6]);
    data.ay = readInt16LE(&buffer[8]);
    data.az = readInt16LE(&buffer[10]);

    return true;
}


// ==================== SENSOR INITIALIZATION ====================

bool initBMI160() {

    Serial.println();
    Serial.println("[BMI160] Initializing...");

    pinMode(PIN_CS, OUTPUT);

    digitalWrite(PIN_CS, HIGH);

    delay(10);

    // Reset and verify SPI communication.
    if (!bmi160SoftReset()) {
        return false;
    }

    // --------------------
    // Configure accelerometer
    // --------------------

    Serial.println("[BMI160] Configuring accelerometer...");

    bmi160WriteReg(
        REG_ACC_CONF,
        ACC_CONF_VALUE
    );

    delay(5);

    bmi160WriteReg(
        REG_ACC_RANGE,
        ACC_RANGE_VALUE
    );

    delay(5);

    // --------------------
    // Configure gyroscope
    // --------------------

    Serial.println("[BMI160] Configuring gyroscope...");

    bmi160WriteReg(
        REG_GYR_CONF,
        GYR_CONF_VALUE
    );

    delay(5);

    bmi160WriteReg(
        REG_GYR_RANGE,
        GYR_RANGE_VALUE
    );

    delay(5);

    // --------------------
    // Enable accelerometer
    // --------------------

    Serial.println("[BMI160] Enabling accelerometer...");

    bmi160WriteReg(
        REG_CMD,
        CMD_ACC_NORMAL
    );

    // Accelerometer startup time.
    delay(50);

    // --------------------
    // Enable gyroscope
    // --------------------

    Serial.println("[BMI160] Enabling gyroscope...");

    bmi160WriteReg(
        REG_CMD,
        CMD_GYR_NORMAL
    );

    // Gyroscope startup and stabilization.
    delay(120);

    // --------------------
    // Verify configuration
    // --------------------

    const uint8_t accConf =
        bmi160ReadReg(REG_ACC_CONF);

    const uint8_t accRange =
        bmi160ReadReg(REG_ACC_RANGE);

    const uint8_t gyrConf =
        bmi160ReadReg(REG_GYR_CONF);

    const uint8_t gyrRange =
        bmi160ReadReg(REG_GYR_RANGE);

    Serial.println();
    Serial.println("[BMI160] Configuration readback:");

    Serial.printf(
        "ACC_CONF:  0x%02X\n",
        accConf
    );

    Serial.printf(
        "ACC_RANGE: 0x%02X\n",
        accRange
    );

    Serial.printf(
        "GYR_CONF:  0x%02X\n",
        gyrConf
    );

    Serial.printf(
        "GYR_RANGE: 0x%02X\n",
        gyrRange
    );

    if (
        accConf != ACC_CONF_VALUE ||
        accRange != ACC_RANGE_VALUE ||
        gyrConf != GYR_CONF_VALUE ||
        gyrRange != GYR_RANGE_VALUE
    ) {

        Serial.println(
            "[ERROR] Sensor configuration verification failed"
        );

        return false;
    }

    // --------------------
    // Verify sensor power modes
    // --------------------

    const uint8_t pmuStatus =
        bmi160ReadReg(REG_PMU_STATUS);

    Serial.printf(
        "[BMI160] PMU_STATUS: 0x%02X\n",
        pmuStatus
    );

    const bool accNormal =
        (pmuStatus & 0x30) == 0x10;

    const bool gyrNormal =
        (pmuStatus & 0x0C) == 0x04;

    if (!accNormal || !gyrNormal) {

        Serial.println(
            "[ERROR] Accelerometer or gyroscope is not in normal mode"
        );

        return false;
    }

    // --------------------
    // Check fatal error flag
    // --------------------

    const uint8_t errorReg =
        bmi160ReadReg(REG_ERR);

    Serial.printf(
        "[BMI160] ERR_REG: 0x%02X\n",
        errorReg
    );

    // Bit 0 = fatal error.
    // Do not reject every non-zero error register value.

    if (errorReg & 0x01) {

        Serial.println(
            "[ERROR] BMI160 fatal error detected"
        );

        return false;
    }

    Serial.println();
    Serial.println("[OK] BMI160 initialized successfully");

    return true;
}


// ==================== GYROSCOPE CALIBRATION ====================

bool calibrateGyroscope(uint16_t samples = 200) {

    if (!sensorReady) {
        return false;
    }

    Serial.println();
    Serial.println("[CAL] Gyroscope calibration started");
    Serial.println("[CAL] Keep the racket completely still");

    double sumX = 0;
    double sumY = 0;
    double sumZ = 0;

    double sumSqX = 0;
    double sumSqY = 0;
    double sumSqZ = 0;

    for (uint16_t i = 0; i < samples; i++) {

        RawImuData raw;

        if (!readRawImu(raw)) {

            Serial.println("[CAL] Sensor read failed");

            return false;
        }

        sumX += raw.gx;
        sumY += raw.gy;
        sumZ += raw.gz;

        sumSqX +=
            static_cast<double>(raw.gx) * raw.gx;

        sumSqY +=
            static_cast<double>(raw.gy) * raw.gy;

        sumSqZ +=
            static_cast<double>(raw.gz) * raw.gz;

        delay(5);
    }

    const double meanX = sumX / samples;
    const double meanY = sumY / samples;
    const double meanZ = sumZ / samples;

    const double varX =
        (sumSqX / samples) - (meanX * meanX);

    const double varY =
        (sumSqY / samples) - (meanY * meanY);

    const double varZ =
        (sumSqZ / samples) - (meanZ * meanZ);

    const float stdX =
        sqrtf(static_cast<float>(max(0.0, varX)));

    const float stdY =
        sqrtf(static_cast<float>(max(0.0, varY)));

    const float stdZ =
        sqrtf(static_cast<float>(max(0.0, varZ)));

    Serial.printf(
        "[CAL] Gyro stddev: X=%.1f Y=%.1f Z=%.1f\n",
        stdX,
        stdY,
        stdZ
    );

    constexpr float MAX_STATIONARY_STDDEV = 100.0f;

    if (
        stdX > MAX_STATIONARY_STDDEV ||
        stdY > MAX_STATIONARY_STDDEV ||
        stdZ > MAX_STATIONARY_STDDEV
    ) {

        gyroCalibrated = false;

        Serial.println(
            "[CAL] FAILED: Racket was moving or sensor is unstable"
        );

        return false;
    }

    gyroBiasX = static_cast<float>(meanX);
    gyroBiasY = static_cast<float>(meanY);
    gyroBiasZ = static_cast<float>(meanZ);

    gyroCalibrated = true;

    Serial.printf(
        "[CAL] SUCCESS: Bias X=%.2f Y=%.2f Z=%.2f\n",
        gyroBiasX,
        gyroBiasY,
        gyroBiasZ
    );

    return true;
}


// ==================== BLE ADVERTISING ====================

void startAdvertising() {

    NimBLEAdvertising* advertising =
        NimBLEDevice::getAdvertising();

    advertising->stop();

    delay(20);

    advertising->setName(DEVICE_NAME);

    advertising->addServiceUUID(SERVICE_UUID);

    advertising->start();

    Serial.println(
        "[BLE] Advertising started: SmartTT_Racket"
    );
}


// ==================== BATTERY ====================

BatteryPacket buildBatteryPacket() {

    BatteryPacket packet{};

    packet.timestamp_ms = millis();

    packet.percent = 0xFF;

    packet.flags = 0x00;

#if BATTERY_MEASUREMENT_ENABLED

    // ESP32-C3: analogReadMilliVolts returns calibrated millivolts at the pin.
    uint32_t pinMv = analogReadMilliVolts(PIN_BATTERY_ADC);

    uint32_t batteryMv =
        static_cast<uint32_t>(pinMv * BATTERY_DIVIDER_RATIO);

    if (batteryMv > 65535UL) {
        batteryMv = 65535UL;
    }

    packet.battery_mv = static_cast<uint16_t>(batteryMv);

    // Simple linear state-of-charge estimate. The client applies its own
    // discharge curve from the reported voltage when a valid packet arrives.
    if (batteryMv >= BATTERY_FULL_MV) {
        packet.percent = 100;
    }
    else if (batteryMv <= BATTERY_EMPTY_MV) {
        packet.percent = 0;
    }
    else {
        packet.percent = static_cast<uint8_t>(
            100UL * (batteryMv - BATTERY_EMPTY_MV) /
            (BATTERY_FULL_MV - BATTERY_EMPTY_MV)
        );
    }

    packet.flags = 0x01; // voltageValid

#endif

    return packet;
}

void processBatterySample() {

    if (batteryCharacteristic == nullptr) {
        return;
    }

    BatteryPacket packet = buildBatteryPacket();

    batteryCharacteristic->setValue(
        reinterpret_cast<uint8_t*>(&packet),
        sizeof(packet)
    );

    if (deviceConnected) {
        batteryCharacteristic->notify();
    }
}


// ==================== BLE INITIALIZATION ====================

void setupBLE() {

    Serial.println("[BLE] Initializing BLE...");

    NimBLEDevice::init(DEVICE_NAME);

    NimBLEDevice::setPower(ESP_PWR_LVL_P9);

    NimBLEServer* server =
        NimBLEDevice::createServer();

    server->setCallbacks(
        new RacketBleCallbacks()
    );

    NimBLEService* service =
        server->createService(SERVICE_UUID);

    imuCharacteristic =
        service->createCharacteristic(
            CHARACTERISTIC_UUID,
            NIMBLE_PROPERTY::NOTIFY
        );

    batteryCharacteristic =
        service->createCharacteristic(
            BATTERY_CHARACTERISTIC_UUID,
            NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY
        );

    // Publish an initial (possibly invalid) battery value for a one-shot READ.
    {
        BatteryPacket initial = buildBatteryPacket();

        batteryCharacteristic->setValue(
            reinterpret_cast<uint8_t*>(&initial),
            sizeof(initial)
        );
    }

    service->start();

    startAdvertising();

    Serial.println("[BLE] Service initialized");
}


// ==================== PACKET CREATION ====================

ImuPacket createPacket(const RawImuData& raw) {

    ImuPacket packet{};

    packet.timestamp_ms = millis();

    packet.ax = raw.ax;
    packet.ay = raw.ay;
    packet.az = raw.az;

    float gx = raw.gx;
    float gy = raw.gy;
    float gz = raw.gz;

    if (gyroCalibrated) {

        gx -= gyroBiasX;
        gy -= gyroBiasY;
        gz -= gyroBiasZ;
    }

    packet.gx = clampInt16(gx);
    packet.gy = clampInt16(gy);
    packet.gz = clampInt16(gz);

    return packet;
}


// ==================== SENSOR STREAM ====================

void processSensorSample() {

    if (!sensorReady) {
        return;
    }

    RawImuData raw;

    if (!readRawImu(raw)) {
        return;
    }

    totalSamples++;

    if (!deviceConnected || imuCharacteristic == nullptr) {
        return;
    }

    ImuPacket packet = createPacket(raw);

    imuCharacteristic->setValue(
        reinterpret_cast<uint8_t*>(&packet),
        sizeof(packet)
    );

    imuCharacteristic->notify();

    totalNotifications++;
}


// ==================== SERIAL DIAGNOSTICS ====================

void printDiagnostics() {

    Serial.println();

    Serial.println(
        "========== TTSWING DIAGNOSTICS =========="
    );

    Serial.printf(
        "Sensor ready: %s\n",
        sensorReady ? "YES" : "NO"
    );

    Serial.printf(
        "Gyro calibrated: %s\n",
        gyroCalibrated ? "YES" : "NO"
    );

    Serial.printf(
        "BLE connected: %s\n",
        deviceConnected ? "YES" : "NO"
    );

    Serial.printf(
        "Total sensor samples: %lu\n",
        static_cast<unsigned long>(totalSamples)
    );

    Serial.printf(
        "Total notifications: %lu\n",
        static_cast<unsigned long>(totalNotifications)
    );

    Serial.printf(
        "Scheduler missed samples: %lu\n",
        static_cast<unsigned long>(schedulerMissedSamples)
    );

    Serial.printf(
        "Gyro bias: %.2f / %.2f / %.2f\n",
        gyroBiasX,
        gyroBiasY,
        gyroBiasZ
    );

    Serial.println(
        "========================================="
    );
}


// ==================== SETUP ====================

void setup() {

    Serial.begin(115200);

    delay(500);

    Serial.println();

    Serial.println(
        "================================"
    );

    Serial.println(
        "       TTSWING FIRMWARE"
    );

    Serial.println(
        "       ESP32-C3 + BMI160"
    );

    Serial.println(
        "       BLE PACKET: 16 BYTES"
    );

    Serial.println(
        "================================"
    );

    // Initialize SPI.

#if BATTERY_MEASUREMENT_ENABLED
    analogReadResolution(12);
    pinMode(PIN_BATTERY_ADC, INPUT);
#endif

    SPI.begin(
        PIN_SCK,
        PIN_MISO,
        PIN_MOSI,
        PIN_CS
    );

    // Initialize BMI160.

    sensorReady = initBMI160();

    if (sensorReady) {

        Serial.println(
            "[OK] Sensor is ready"
        );

        gyroCalibrated =
            calibrateGyroscope(200);

        if (!gyroCalibrated) {

            Serial.println(
                "[WARNING] Gyro calibration failed; raw gyro will be streamed"
            );
        }
    }
    else {

        Serial.println();

        Serial.println(
            "[CRITICAL] BMI160 unavailable"
        );

        Serial.println(
            "[CRITICAL] Sensor notifications will be disabled"
        );
    }

    // BLE remains active even if sensor initialization fails.

    setupBLE();

    Serial.println();

    Serial.println(
        "[READY] TTSWING firmware initialized"
    );
}


// ==================== MAIN LOOP ====================

void loop() {

    static uint32_t lastSampleUs = micros();

    static uint32_t lastDiagnosticsMs = 0;

    static uint32_t lastBatteryMs = 0;

    const uint32_t nowMs = millis();

    // Restart advertising after disconnection.

    if (
        !deviceConnected &&
        advertisingRestartRequired &&
        (nowMs - disconnectTimestampMs >= 150)
    ) {

        advertisingRestartRequired = false;

        startAdvertising();
    }

    // 200Hz sensor sampling.

    if (sensorReady) {

        const uint32_t nowUs = micros();

        if (
            static_cast<uint32_t>(
                nowUs - lastSampleUs
            ) >= SAMPLE_INTERVAL_US
        ) {

            lastSampleUs += SAMPLE_INTERVAL_US;

            // Prevent bursts of old samples after a delay.

            if (
                static_cast<uint32_t>(
                    nowUs - lastSampleUs
                ) >= SAMPLE_INTERVAL_US
            ) {

                schedulerMissedSamples++;

                lastSampleUs = nowUs;
            }

            processSensorSample();
        }
    }

    // Battery telemetry every ~1 second.

    if (nowMs - lastBatteryMs >= 1000) {

        lastBatteryMs = nowMs;

        processBatterySample();
    }

    // Diagnostics every 5 seconds.

    if (nowMs - lastDiagnosticsMs >= 5000) {

        lastDiagnosticsMs = nowMs;

        printDiagnostics();
    }

    delay(1);
}
