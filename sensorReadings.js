import { query } from "./connection.js";

const SENSOR_READING_METRICS = Object.freeze({
    temperatureF: "temperature_f",
    temperatureC: "temperature_c",
    distanceCm: "distance_cm"
});

async function initializeSensorReadings() {
    await query(`
        CREATE TABLE IF NOT EXISTS sensor_readings (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            temperature_f DECIMAL(6, 2) NULL,
            temperature_c DECIMAL(6, 2) NULL,
            distance_cm DECIMAL(8, 2) NOT NULL,
            recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            INDEX idx_sensor_readings_recorded_at (recorded_at)
        ) ENGINE=InnoDB
    `);

    const columns = await query("SHOW COLUMNS FROM sensor_readings");
    const columnNames = new Set(columns.map((column) => column.Field));

    if (!columnNames.has("temperature_f")) {
        await query(
            "ALTER TABLE sensor_readings ADD COLUMN temperature_f DECIMAL(6, 2) NULL"
        );
    }

    if (!columnNames.has("temperature_c")) {
        await query(
            "ALTER TABLE sensor_readings ADD COLUMN temperature_c DECIMAL(6, 2) NULL"
        );
    }

    if (!columnNames.has("recorded_at")) {
        await query(
            "ALTER TABLE sensor_readings ADD COLUMN recorded_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP"
        );
    }
}

async function createSensorReading({ temperatureF, temperatureC, distanceCm }) {
    return await query(
        `INSERT INTO sensor_readings
            (temperature_f, temperature_c, distance_cm, recorded_at)
         VALUES (?, ?, ?, CURRENT_TIMESTAMP)`,
        [temperatureF, temperatureC, distanceCm]
    );
}

async function getSensorReadings(metric, limit, { startDate, endDate } = {}) {
    if (!Object.values(SENSOR_READING_METRICS).includes(metric)) {
        throw new Error("Unsupported sensor reading metric.");
    }

    const conditions = [`${metric} IS NOT NULL`, "recorded_at IS NOT NULL"];
    const parameters = [];
    if (startDate) {
        conditions.push("recorded_at >= ?");
        parameters.push(startDate);
    }
    if (endDate) {
        conditions.push("recorded_at < DATE_ADD(?, INTERVAL 1 DAY)");
        parameters.push(endDate);
    }

    const hasDateRange = Boolean(startDate || endDate);
    const hasLimit = !hasDateRange && Number.isFinite(limit);
    if (hasLimit) {
        parameters.push(limit);
    }

    const limitClause = hasLimit ? "LIMIT ?" : "";
    const rows = await query(
        `SELECT reading.recorded_at AS timestamp, reading.${metric} AS value
         FROM sensor_readings AS reading
         INNER JOIN (
             SELECT MAX(id) AS id
             FROM sensor_readings
             WHERE ${conditions.join(" AND ")}
             GROUP BY recorded_at
         ) AS latest ON latest.id = reading.id
         ORDER BY reading.recorded_at DESC, reading.id DESC
         ${limitClause}`,
        parameters
    );

    return rows.reverse().map((row) => ({
        timestamp: row.timestamp,
        value: Number(row.value)
    }));
}

export {
    createSensorReading,
    getSensorReadings,
    initializeSensorReadings,
    SENSOR_READING_METRICS
};
