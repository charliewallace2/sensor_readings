import express from "express";
import { fileURLToPath } from "node:url";

import {
    createSensorReading,
    getSensorReadings,
    SENSOR_READING_METRICS
} from "./sensorReadings.js";

import {
    sendDistanceAlert,
    sendTemperatureAlert,
    sendTextMessage
} from "./twilio.js";

const app = express();
const publicDirectory = fileURLToPath(new URL("./public", import.meta.url));
const dashboardPath = fileURLToPath(new URL("./public/index.html", import.meta.url));
const modelPath = fileURLToPath(new URL("./model.js", import.meta.url));

const TEMPERATURE_ALERT_LIMIT_F = 60;
const DISTANCE_ALERT_LIMIT_CM = 35;
const DISTANCE_ALERT_DURATION_MS = 60 * 1000;
const MAX_DISTANCE_SAMPLE_GAP_MS = 5 * 1000;
const MAX_READINGS = 25;

let temperatureIsBelowLimit = false;
let temperatureConditionVersion = 0;
let temperatureAlertSent = false;
let temperatureAlertInProgress = false;
let distanceBelowSince = null;
let distanceLastSampleAt = null;
let distanceConditionVersion = 0;
let distanceAlertSent = false;
let distanceAlertInProgress = false;

app.use(express.json());
app.use(express.static(publicDirectory));

app.get("/dashboard", (req, res) => {
    res.sendFile(dashboardPath);
});

app.get("/model.js", (req, res) => {
    res.sendFile(modelPath);
});

async function handleSmsRequest(req, res) {
    const source = req.method === "GET" ? req.query : req.body;
    const isTestRequest = req.path === "/test-sms";
    const to = source.to || source.phoneNumber ||
        (isTestRequest ? process.env.MY_PHONE_NUMBER : undefined);
    const body = source.body || source.message ||
        (isTestRequest ? "sms_internal_alerts" : undefined);

    if (!to || typeof to !== "string") {
        return res.status(400).json({
            success: false,
            message: "A valid recipient phone number is required."
        });
    }

    if (!body || typeof body !== "string") {
        return res.status(400).json({
            success: false,
            message: "A text message body is required."
        });
    }

    try {
        const message = await sendTextMessage({ to, body });

        res.json({
            success: true,
            message: "SMS submitted successfully.",
            sid: message.sid
        });
    } catch (error) {
        console.error("SMS error:", error.message);

        res.status(500).json({
            success: false,
            message: "SMS submission failed."
        });
    }
}

app.get("/test-sms", handleSmsRequest);
app.post("/test-sms", handleSmsRequest);
app.post("/send-sms", handleSmsRequest);

function isValidSensorReading(body) {
    return body &&
        typeof body.temperature_f === "number" &&
        Number.isFinite(body.temperature_f) &&
        typeof body.temperature_c === "number" &&
        Number.isFinite(body.temperature_c) &&
        typeof body.distance_cm === "number" &&
        Number.isFinite(body.distance_cm) &&
        body.distance_cm >= 0;
}

async function sendSensorAlerts({ temperatureF, distanceCm, now }) {
    const failures = [];
    const isTemperatureBelowLimit = temperatureF < TEMPERATURE_ALERT_LIMIT_F;

    if (isTemperatureBelowLimit !== temperatureIsBelowLimit) {
        temperatureIsBelowLimit = isTemperatureBelowLimit;
        temperatureConditionVersion += 1;
        temperatureAlertSent = false;
    }

    if (isTemperatureBelowLimit) {
        if (!temperatureAlertSent && !temperatureAlertInProgress) {
            const conditionVersion = temperatureConditionVersion;
            temperatureAlertInProgress = true;
            try {
                await sendTemperatureAlert(temperatureF);
                if (
                    temperatureIsBelowLimit &&
                    conditionVersion === temperatureConditionVersion
                ) {
                    temperatureAlertSent = true;
                }
            } catch (error) {
                console.error("Temperature alert SMS failed:", error.message);
                failures.push("temperature");
            } finally {
                temperatureAlertInProgress = false;
            }
        }
    }

    if (distanceCm < DISTANCE_ALERT_LIMIT_CM) {
        if (
            distanceLastSampleAt !== null &&
            now - distanceLastSampleAt > MAX_DISTANCE_SAMPLE_GAP_MS
        ) {
            distanceBelowSince = null;
            distanceAlertSent = false;
            distanceConditionVersion += 1;
        }

        if (distanceBelowSince === null) {
            distanceBelowSince = now;
            distanceAlertSent = false;
        }
        distanceLastSampleAt = now;

        if (
            now - distanceBelowSince > DISTANCE_ALERT_DURATION_MS &&
            !distanceAlertSent &&
            !distanceAlertInProgress
        ) {
            const conditionVersion = distanceConditionVersion;
            distanceAlertInProgress = true;
            try {
                await sendDistanceAlert(distanceCm);
                if (
                    distanceBelowSince !== null &&
                    conditionVersion === distanceConditionVersion
                ) {
                    distanceAlertSent = true;
                }
            } catch (error) {
                console.error("Distance alert SMS failed:", error.message);
                failures.push("distance");
            } finally {
                distanceAlertInProgress = false;
            }
        }
    } else {
        distanceBelowSince = null;
        distanceLastSampleAt = null;
        distanceAlertSent = false;
        distanceConditionVersion += 1;
    }

    return failures;
}

async function handleSensorReading(req, res) {
    if (!isValidSensorReading(req.body)) {
        return res.status(400).json({
            success: false,
            message: "temperature_f, temperature_c, and a non-negative distance_cm are required as numbers."
        });
    }

    try {
        const result = await createSensorReading({
            temperatureF: req.body.temperature_f,
            temperatureC: req.body.temperature_c,
            distanceCm: req.body.distance_cm
        });
        const alertFailures = await sendSensorAlerts({
            temperatureF: req.body.temperature_f,
            distanceCm: req.body.distance_cm,
            now: Date.now()
        });

        res.status(201).json({
            success: true,
            id: result.insertId,
            alertFailures
        });
    } catch (error) {
        console.error("Could not save sensor reading:", error.message);
        res.status(500).json({
            success: false,
            message: "Could not save the sensor reading."
        });
    }
}

app.post("/api/sensor-data", handleSensorReading);
app.post("/sensor-data", handleSensorReading);

function registerReadingRoute(path, metric, unit, limit = MAX_READINGS) {
    app.get(path, async (req, res) => {
        const { startDate, endDate } = req.query;
        if (
            (startDate !== undefined && !isValidDateOnly(startDate)) ||
            (endDate !== undefined && !isValidDateOnly(endDate))
        ) {
            return res.status(400).json({
                success: false,
                message: "Date filters must use the YYYY-MM-DD format."
            });
        }

        if (startDate && endDate && startDate > endDate) {
            return res.status(400).json({
                success: false,
                message: "Start date must be on or before the end date."
            });
        }

        try {
            const readings = await getSensorReadings(metric, limit, {
                startDate,
                endDate
            });
            res.json({ unit, readings });
        } catch (error) {
            console.error(`Could not load ${metric} readings:`, error.message);
            res.status(500).json({
                success: false,
                message: "Could not load sensor readings."
            });
        }
    });
}

function isValidDateOnly(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
}

registerReadingRoute(
    "/api/sensor-readings/temperature-f",
    SENSOR_READING_METRICS.temperatureF,
    "°F"
);
registerReadingRoute(
    "/api/sensor-readings/temperature-c",
    SENSOR_READING_METRICS.temperatureC,
    "°C"
);
registerReadingRoute(
    "/api/sensor-readings/distance-cm",
    SENSOR_READING_METRICS.distanceCm,
    "cm",
    null
);

export { app };
