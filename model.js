const temperatureUnit = document.getElementById("temperature-unit");
const temperatureCanvas = document.getElementById("temperature-chart");
const distanceCmCanvas = document.getElementById("distance-cm-chart");
const distanceInCanvas = document.getElementById("distance-in-chart");
const statusMessage = document.getElementById("dashboard-status");
const MAX_DISTANCE_READINGS = 25;
const DISTANCE_GAP_THRESHOLD_MS = 15 * 60 * 1000;

function formatGapDuration(durationMs) {
    const totalMinutes = Math.round(durationMs / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

const distanceGapPlugin = {
    id: "distanceReadingGaps",
    afterDatasetsDraw(chart) {
        const dataset = chart.data.datasets[0];
        const xScale = chart.scales.x;
        if (!dataset || !xScale || dataset.data.length < 2) {
            return;
        }

        const { ctx, chartArea } = chart;
        ctx.save();
        ctx.beginPath();
        ctx.rect(
            chartArea.left,
            chartArea.top,
            chartArea.right - chartArea.left,
            chartArea.bottom - chartArea.top
        );
        ctx.clip();

        for (let index = 1; index < dataset.data.length; index += 1) {
            const previous = dataset.data[index - 1];
            const current = dataset.data[index];
            const durationMs = current.x - previous.x;
            if (durationMs <= DISTANCE_GAP_THRESHOLD_MS) {
                continue;
            }

            const startX = xScale.getPixelForValue(previous.x);
            const endX = xScale.getPixelForValue(current.x);
            const left = Math.min(startX, endX);
            const width = Math.abs(endX - startX);
            const label = `No readings for ${formatGapDuration(durationMs)}`;

            ctx.fillStyle = "rgba(231, 111, 81, 0.12)";
            ctx.fillRect(left, chartArea.top, width, chartArea.bottom - chartArea.top);
            ctx.strokeStyle = "#e76f51";
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(startX, chartArea.top);
            ctx.lineTo(startX, chartArea.bottom);
            ctx.moveTo(endX, chartArea.top);
            ctx.lineTo(endX, chartArea.bottom);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.font = "12px system-ui, sans-serif";
            ctx.fillStyle = "#9c3d2c";
            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            if (width > ctx.measureText(label).width + 8) {
                ctx.fillText(label, (startX + endX) / 2, chartArea.top + 4);
            }
        }

        ctx.restore();
    }
};

const temperatureChart = new Chart(temperatureCanvas, {
    type: "line",
    data: {
        labels: [],
        datasets: [{
            label: "Temperature",
            data: [],
            borderColor: "#e76f51",
            backgroundColor: "rgba(231, 111, 81, 0.18)",
            fill: true,
            tension: 0.25
        }]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
            y: {
                title: { display: true, text: "Temperature" }
            },
            x: {
                title: { display: true, text: "Time" }
            }
        }
    }
});

const distanceCmChart = new Chart(distanceCmCanvas, {
    type: "scatter",
    data: {
        datasets: [{
            label: "Distance (cm)",
            data: [],
            backgroundColor: "#2a9d8f"
        }]
    },
    plugins: [distanceGapPlugin],
    options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
            x: {
                type: "linear",
                title: { display: true, text: "Time" },
                ticks: {
                    callback: (value) => new Date(Number(value)).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit"
                    })
                }
            },
            y: {
                min: 25,
                max: 100,
                title: { display: true, text: "Distance (cm)" }
            }
        }
    }
});

const distanceInChart = new Chart(distanceInCanvas, {
    type: "scatter",
    data: {
        datasets: [{
            label: "Distance (in)",
            data: [],
            backgroundColor: "#457b9d"
        }]
    },
    plugins: [distanceGapPlugin],
    options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
            x: {
                type: "linear",
                title: { display: true, text: "Time" },
                ticks: {
                    callback: (value) => new Date(Number(value)).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit"
                    })
                }
            },
            y: {
                min: 25 / 2.54,
                max: 100 / 2.54,
                title: { display: true, text: "Distance (inches)" }
            }
        }
    }
});

async function loadReadings(endpoint) {
    const response = await fetch(endpoint);
    if (!response.ok) {
        throw new Error(`Request failed (${response.status})`);
    }

    const result = await response.json();
    if (!Array.isArray(result.readings)) {
        throw new Error("The server returned an invalid readings response.");
    }
    return result.readings;
}

function timeLabels(readings) {
    return readings.map((reading) => {
        const time = new Date(reading.timestamp);
        return Number.isNaN(time.getTime())
            ? String(reading.timestamp)
            : time.toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
            });
    });
}

function distancePoints(readings, conversionFactor = 1) {
    return readings.map((reading) => {
        const x = new Date(reading.timestamp).getTime();
        const y = Number(reading.value) * conversionFactor;
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
            throw new Error("The server returned an invalid distance reading.");
        }

        return { x, y };
    });
}

async function refreshTemperatureChart() {
    const unit = temperatureUnit.value;
    const endpoint = unit === "f"
        ? "/api/sensor-readings/temperature-f"
        : "/api/sensor-readings/temperature-c";

    try {
        const readings = await loadReadings(endpoint);
        temperatureChart.data.labels = timeLabels(readings);
        temperatureChart.data.datasets[0].label =
            unit === "f" ? "Temperature (°F)" : "Temperature (°C)";
        temperatureChart.data.datasets[0].data =
            readings.map((reading) => Number(reading.value));
        temperatureChart.options.scales.y.title.text =
            unit === "f" ? "Temperature (°F)" : "Temperature (°C)";
        temperatureChart.update();
        statusMessage.textContent = readings.length
            ? `Updated ${new Date().toLocaleTimeString()}.`
            : "No temperature readings have been recorded yet.";
    } catch (error) {
        console.error("Could not load temperature readings:", error);
        statusMessage.textContent = "Could not load temperature readings. Check the server and database configuration.";
    }
}

async function loadDistanceCharts() {
    try {
        const readings = await loadReadings("/api/sensor-readings/distance-cm");
        const recentReadings = readings.slice(-MAX_DISTANCE_READINGS);

        distanceCmChart.data.datasets[0].data = distancePoints(recentReadings);
        distanceCmChart.update();

        distanceInChart.data.datasets[0].data =
            distancePoints(recentReadings, 1 / 2.54);
        distanceInChart.update();
    } catch (error) {
        console.error("Could not load distance readings:", error);
        statusMessage.textContent = "Could not load distance readings. Check the server and database configuration.";
    }
}

temperatureUnit.addEventListener("change", refreshTemperatureChart);
loadDistanceCharts();
refreshTemperatureChart();
window.setInterval(refreshTemperatureChart, 5000);
