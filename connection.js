import "dotenv/config";
import mysql from "mysql2/promise";

const requiredConfig = ["DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME"];
const missingConfig = requiredConfig.filter(
    (name) => !process.env[name]?.trim()
);

if (missingConfig.length > 0) {
    throw new Error(
        `Missing required database environment variables: ${missingConfig.join(", ")}`
    );
}

// Create a connection pool
const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

async function query(sql, params = []) {
    const [results] = await pool.execute(sql, params);
    return results;
}

export { query };