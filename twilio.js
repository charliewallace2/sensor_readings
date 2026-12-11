import "dotenv/config";
import twilio from "twilio";

function getClient() {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;

    if (!accountSid || !authToken) {
        throw new Error("TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN must be configured.");
    }

    return twilio(accountSid, authToken);
}

async function sendTextMessage(options = {}) {
    const settings = typeof options === "string"
        ? { body: options }
        : options;

    const body = settings.body || settings.message || "sms_internal_alerts";
    const to = settings.to || settings.phoneNumber || process.env.MY_PHONE_NUMBER;

    const message = await getClient().messages.create({
        body,
        from: process.env.TWILIO_PHONE_NUMBER,
        to
    });

    console.log("SMS submitted:", message.sid);
    return message;
}

async function sendTemperatureAlert(temperatureC) {
    return await sendTextMessage({
        body: `Temperature alert: the temperature has been below 15°C for 4 consecutive readings (currently ${temperatureC.toFixed(1)}°C).`
    });
}

async function sendDistanceAlert(distanceCm) {
    return await sendTextMessage({
        body: `Distance alert: the distance has been below 20 cm for 4 consecutive readings (currently ${distanceCm.toFixed(1)} cm).`
    });
}

export { sendDistanceAlert, sendTemperatureAlert, sendTextMessage };