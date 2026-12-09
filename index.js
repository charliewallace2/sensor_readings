import "dotenv/config";
import { app } from "./app.js";
import { initializeSensorReadings } from "./sensorReadings.js";

const port = Number(process.env.PORT || 3000);

try {
    await initializeSensorReadings();
    app.listen(port, () => {
        console.log(`Application listening at http://localhost:${port}`);
    });
} catch (error) {
    console.error("Could not initialize the sensor_readings table:", error.message);
    process.exitCode = 1;
}
