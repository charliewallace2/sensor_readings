const temperatureUnit = document.getElementById("temperature-unit");
const temperatureDate = document.getElementById("temperature-date");
const temperatureTimeOfDay = document.getElementById("temperature-time-of-day");
const temperatureCanvas = document.getElementById("temperature-chart");
const distanceCmCanvas = document.getElementById("distance-cm-chart");
const distanceInCanvas = document.getElementById("distance-in-chart");
const statusMessage = document.getElementById("dashboard-status");

const distanceStateLabelsCm = [
    "Open (0 - 60 cm)",
    "Partially Open (61 - 80 cm)",
    "Closed (81+ cm)"
];
const distanceStateLabelsIn = [
    "Open (0 - 23.6 in)",
    "Partially Open (24 - 31.5 in)",
    "Closed (31.8+ in)"
];
const distanceStateColors = ["#7f2339", "#e33474", "#f4b2d6"];
const temperatureTimePeriods = [
    { value: "morning", startMinute: 0, endMinute: 288 },
    { value: "mid-morning", startMinute: 288, endMinute: 576 },
    { value: "noon", startMinute: 576, endMinute: 864 },
    { value: "afternoon", startMinute: 864, endMinute: 1152 },
    { value: "evening", startMinute: 1152, endMinute: 1440 }
];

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
    type: "pie",
    data: {
        labels: distanceStateLabelsCm,
        datasets: [{
            data: [0, 0, 0],
            backgroundColor: distanceStateColors
        }]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            tooltip: {
                callbacks: {
                    label: (context) => {
                        const total = context.dataset.data.reduce((sum, value) => sum + value, 0);
                        const count = context.raw;
                        const percentage = total ? (count / total * 100).toFixed(1) : "0.0";
                        return `${context.label}: ${count} readings (${percentage}%)`;
                    }
                }
            }
        }
    }
});

const distanceInChart = new Chart(distanceInCanvas, {
    type: "pie",
    data: {
        labels: distanceStateLabelsIn,
        datasets: [{
            data: [0, 0, 0],
            backgroundColor: distanceStateColors
        }]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            tooltip: {
                callbacks: {
                    label: (context) => {
                        const total = context.dataset.data.reduce((sum, value) => sum + value, 0);
                        const count = context.raw;
                        const percentage = total ? (count / total * 100).toFixed(1) : "0.0";
                        return `${context.label}: ${count} readings (${percentage}%)`;
                    }
                }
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
            : time.toLocaleString([], {
                year: "numeric",
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
            });
    });
}

function temperatureDateRange() {
    const selectedDate = temperatureDate.value;
    if (!selectedDate) {
        return { error: "Select a date to view temperature readings." };
    }

    return { startDate: selectedDate, endDate: selectedDate };
}

function filterTemperatureReadingsByTime(readings) {
    const selectedPeriod = temperatureTimeOfDay.value;
    if (selectedPeriod === "all") {
        return readings;
    }

    const period = temperatureTimePeriods.find(({ value }) => value === selectedPeriod);
    if (!period) {
        throw new Error("The selected time of day is invalid.");
    }

    return readings.filter((reading) => {
        const time = new Date(reading.timestamp);
        if (!Number.isFinite(time.getTime())) {
            throw new Error("The server returned a temperature reading with an invalid timestamp.");
        }

        const minuteOfDay = time.getHours() * 60 + time.getMinutes();
        return minuteOfDay >= period.startMinute && minuteOfDay < period.endMinute;
    });
}

function distanceStateCounts(readings) {
    const counts = [0, 0, 0];
    readings.forEach((reading) => {
        const distance = Number(reading.value);
        if (!Number.isFinite(distance) || distance < 0) {
            throw new Error("The server returned an invalid distance reading.");
        }

        if (distance <= 60) {
            counts[0] += 1;
        } else if (distance <= 80) {
            counts[1] += 1;
        } else {
            counts[2] += 1;
        }
    });
    return counts;
}

async function refreshTemperatureChart() {
    const range = temperatureDateRange();
    if (range.error) {
        statusMessage.textContent = range.error;
        return;
    }

    const unit = temperatureUnit.value;
    const endpoint = unit === "f"
        ? "/api/sensor-readings/temperature-f"
        : "/api/sensor-readings/temperature-c";
    const query = new URLSearchParams();
    if (range.startDate) {
        query.set("startDate", range.startDate);
    }
    if (range.endDate) {
        query.set("endDate", range.endDate);
    }
    const queryString = query.toString();

    try {
        const readings = await loadReadings(
            queryString ? `${endpoint}?${queryString}` : endpoint
        );
        const filteredReadings = filterTemperatureReadingsByTime(readings);
        temperatureChart.data.labels = timeLabels(filteredReadings);
        temperatureChart.data.datasets[0].label =
            unit === "f" ? "Temperature (°F)" : "Temperature (°C)";
        temperatureChart.data.datasets[0].data =
            filteredReadings.map((reading) => Number(reading.value));
        temperatureChart.options.scales.y.title.text =
            unit === "f" ? "Temperature (°F)" : "Temperature (°C)";
        temperatureChart.update();
        const emptyMessage = temperatureTimeOfDay.value === "all"
            ? "No temperature readings were recorded on the selected date."
            : "No temperature readings match the selected date and time.";
        statusMessage.textContent = filteredReadings.length
            ? `Updated ${new Date().toLocaleTimeString()}. Showing ${filteredReadings.length} temperature reading(s).`
            : emptyMessage;
    } catch (error) {
        console.error("Could not load temperature readings:", error);
        statusMessage.textContent = "Could not load temperature readings. Check the server and database configuration.";
    }
}

async function loadDistanceCharts() {
    try {
        const readings = await loadReadings("/api/sensor-readings/distance-cm");
        const counts = distanceStateCounts(readings);

        distanceCmChart.data.datasets[0].data = counts;
        distanceCmChart.update();

        distanceInChart.data.datasets[0].data = [...counts];
        distanceInChart.update();
    } catch (error) {
        console.error("Could not load distance readings:", error);
        statusMessage.textContent = "Could not load distance readings. Check the server and database configuration.";
    }
}

temperatureUnit.addEventListener("change", refreshTemperatureChart);
temperatureDate.addEventListener("change", refreshTemperatureChart);
temperatureTimeOfDay.addEventListener("change", refreshTemperatureChart);
loadDistanceCharts();
refreshTemperatureChart();
window.setInterval(refreshTemperatureChart, 5000);
