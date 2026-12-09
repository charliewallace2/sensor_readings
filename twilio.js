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

async function sendTemperatureAlert(temperatureF) {
    return await sendTextMessage({
        body: `Temperature alert: the temperature has dropped to ${temperatureF.toFixed(1)}°F, below 60°F.`
    });
}

async function sendDistanceAlert(distanceCm) {
    return await sendTextMessage({
        body: `Distance alert: an object has stayed closer than 35 cm for more than 60 seconds (currently ${distanceCm.toFixed(1)} cm).`
    });
}

export { sendDistanceAlert, sendTemperatureAlert, sendTextMessage };