const temperatureUnit = document.getElementById("temperature-unit");
const temperatureDate = document.getElementById("temperature-date");
const temperatureTimeOfDay = document.getElementById("temperature-time-of-day");
const temperatureCanvas = document.getElementById("temperature-chart");
const distanceCmCanvas = document.getElementById("distance-cm-chart");
const temperatureDistributionCanvas = document.getElementById("temperature-distribution-chart");
const temperatureTimezoneLabel = document.getElementById("temperature-timezone");
const statusMessage = document.getElementById("dashboard-status");

temperatureTimezoneLabel.textContent =
    Intl.DateTimeFormat().resolvedOptions().timeZone || "browser local time";

const distanceStateLabelsCm = [
    "Open (0 - 60 cm)",
    "Partially Open (61 - 80 cm)",
    "Closed (81+ cm)"
];
const distanceStateColors = ["#7f2339", "#e33474", "#f4b2d6"];
const temperatureDistributionColors = ["#2f46a2", "#5081ca", "#91baed", "#c2e6fc"];
const TEMPERATURE_BUCKET_MINUTES = 15;
const temperatureTimePeriods = [
    { value: "morning", startMinute: 0, endMinute: 360 },
    { value: "mid-day", startMinute: 360, endMinute: 720 },
    { value: "afternoon", startMinute: 720, endMinute: 1080 },
    { value: "evening", startMinute: 1080, endMinute: 1440 }
];
let temperatureBuckets = [];

const temperatureChart = new Chart(temperatureCanvas, {
    type: "line",
    data: {
        labels: [],
        datasets: [{
            label: "Temperature",
            data: [],
            borderColor: "#197627",
            backgroundColor: "rgba(81, 231, 104, 0.18)",
            fill: true,
            tension: 0.12
        }]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            tooltip: {
                callbacks: {
                    label: (context) => {
                        const bucket = temperatureBuckets[context.dataIndex];
                        return `${context.dataset.label}: ${Number(context.raw).toFixed(1)} average (${bucket.count} readings; ${bucket.minimum.toFixed(1)}-${bucket.maximum.toFixed(1)})`;
                    }
                }
            }
        },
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

const temperatureDistributionChart = new Chart(temperatureDistributionCanvas, {
    type: "pie",
    data: {
        labels: ["Range 1", "Range 2", "Range 3", "Range 4"],
        datasets: [{
            data: [0, 0, 0, 0],
            backgroundColor: temperatureDistributionColors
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

function aggregateTemperatureReadings(readings) {
    const buckets = new Map();
    readings.forEach((reading) => {
        const time = new Date(reading.timestamp);
        const value = Number(reading.value);
        if (!Number.isFinite(time.getTime()) || !Number.isFinite(value)) {
            throw new Error("The server returned an invalid temperature reading.");
        }

        const minuteOfDay = time.getHours() * 60 + time.getMinutes();
        const bucketMinute = Math.floor(minuteOfDay / TEMPERATURE_BUCKET_MINUTES) *
            TEMPERATURE_BUCKET_MINUTES;
        let bucket = buckets.get(bucketMinute);
        if (!bucket) {
            bucket = {
                minute: bucketMinute,
                sum: 0,
                count: 0,
                minimum: Infinity,
                maximum: -Infinity
            };
            buckets.set(bucketMinute, bucket);
        }

        bucket.sum += value;
        bucket.count += 1;
        bucket.minimum = Math.min(bucket.minimum, value);
        bucket.maximum = Math.max(bucket.maximum, value);
    });

    return Array.from(buckets.values())
        .sort((left, right) => left.minute - right.minute)
        .map((bucket) => ({
            label: `${String(Math.floor(bucket.minute / 60)).padStart(2, "0")}:${String(bucket.minute % 60).padStart(2, "0")}`,
            average: bucket.sum / bucket.count,
            count: bucket.count,
            minimum: bucket.minimum,
            maximum: bucket.maximum
        }));
}

function temperatureDistribution(readings, unit) {
    const labels = ["Range 1", "Range 2", "Range 3", "Range 4"];
    const counts = [0, 0, 0, 0];
    if (!readings.length) {
        return { labels, counts };
    }

    const values = readings.map((reading) => Number(reading.value));
    if (values.some((value) => !Number.isFinite(value))) {
        throw new Error("The server returned an invalid temperature reading.");
    }

    let minimum = values.reduce((current, value) => Math.min(current, value), Infinity);
    let maximum = values.reduce((current, value) => Math.max(current, value), -Infinity);
    if (minimum === maximum) {
        minimum -= 0.5;
        maximum += 0.5;
    }

    const rangeWidth = (maximum - minimum) / counts.length;
    values.forEach((value) => {
        const index = Math.min(
            counts.length - 1,
            Math.floor((value - minimum) / rangeWidth)
        );
        counts[index] += 1;
    });

    const unitLabel = unit === "f" ? "°F" : "°C";
    const rangeLabels = labels.map((_, index) => {
        const lower = minimum + rangeWidth * index;
        const upper = index === labels.length - 1
            ? maximum
            : minimum + rangeWidth * (index + 1);
        return index === labels.length - 1
            ? `${lower.toFixed(2)}-${upper.toFixed(2)}${unitLabel}`
            : `${lower.toFixed(2)} to <${upper.toFixed(2)}${unitLabel}`;
    });

    return { labels: rangeLabels, counts };
}

function temperatureDateRange() {
    const selectedDate = temperatureDate.value;
    if (!selectedDate) {
        return { error: "Select a date to view temperature readings." };
    }

    const localStart = new Date(`${selectedDate}T00:00:00`);
    if (!Number.isFinite(localStart.getTime()) || localDateString(localStart) !== selectedDate) {
        return { error: "The selected date is invalid." };
    }

    const localEnd = new Date(localStart);
    localEnd.setDate(localEnd.getDate() + 1);
    const finalMillisecond = new Date(localEnd.getTime() - 1);

    return {
        selectedDate,
        startDate: localStart.toISOString().slice(0, 10),
        endDate: finalMillisecond.toISOString().slice(0, 10)
    };
}

function localDateString(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function filterTemperatureReadingsByDate(readings, selectedDate) {
    return readings.filter((reading) => {
        const time = new Date(reading.timestamp);
        if (!Number.isFinite(time.getTime())) {
            throw new Error("The server returned a temperature reading with an invalid timestamp.");
        }

        return localDateString(time) === selectedDate;
    });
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
        const selectedDayReadings = filterTemperatureReadingsByDate(
            readings,
            range.selectedDate
        );
        const filteredReadings = filterTemperatureReadingsByTime(selectedDayReadings);
        temperatureBuckets = aggregateTemperatureReadings(filteredReadings);
        const distribution = temperatureDistribution(selectedDayReadings, unit);
        temperatureChart.data.labels = temperatureBuckets.map((bucket) => bucket.label);
        temperatureChart.data.datasets[0].label =
            unit === "f" ? "Temperature (°F)" : "Temperature (°C)";
        temperatureChart.data.datasets[0].data =
            temperatureBuckets.map((bucket) => bucket.average);
        temperatureChart.options.scales.y.title.text =
            unit === "f" ? "Temperature (°F)" : "Temperature (°C)";
        temperatureChart.update();
        temperatureDistributionChart.data.labels = distribution.labels;
        temperatureDistributionChart.data.datasets[0].data = distribution.counts;
        temperatureDistributionChart.update();
        const emptyMessage = temperatureTimeOfDay.value === "all"
            ? "No temperature readings were recorded on the selected date."
            : "No temperature readings match the selected date and time.";
        statusMessage.textContent = temperatureBuckets.length
            ? `Updated ${new Date().toLocaleTimeString()}`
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
