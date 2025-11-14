const express = require('express');
const { google } = require('googleapis');
const fsAsync = require('fs').promises;
const moment = require('moment');
const OpenAI = require("openai");
const axios = require("axios");
const { createQuotePDF } = require("./createQuotePDF");
const { getOauthClient } = require("./oauth");

const COMMODITIES_REQUIRE_CLIMATE_CONTROL = ["electronics"];
const client = new OpenAI();

function parseMessageBody(payload) {
    let bodyData = '';

    // Single-part messages have the body data directly in payload.body.data
    if (payload.body && payload.body.data) {
        bodyData = payload.body.data;
    }
    // Multipart messages require searching through parts
    else if (payload.parts) {
        for (const part of payload.parts) {
            // Look for text/plain or text/html parts
            if (part.mimeType === 'text/plain' || part.mimeType === 'text/html') {
                if (part.body && part.body.data) {
                    bodyData = part.body.data;
                    break; // Use the first suitable part found
                }
            }
        }
    }

    // Gmail API uses Base64 URL-safe encoding, which needs to be handled correctly
    if (bodyData) {
        // Replace URL-safe characters with standard Base64 characters
        const standardBase64 = bodyData.replace(/-/g, '+').replace(/_/g, '/');
        try {
            return Buffer.from(standardBase64, 'base64').toString('utf-8');
        } catch (e) {
            console.error("Decoding failed:", e);
            return bodyData; // Return raw data if decoding fails
        }
    }

    return null;
}

async function getNewEmails() {
    const oAuth2Client = await getOauthClient();
    const gmail = google.gmail({ version: 'v1', auth: oAuth2Client });
    const afterTime = moment().subtract(30, 'minutes').unix();

    let response = await gmail.users.messages.list({
        userId: 'me',
        //q: `after:${afterTime}`,
        //q: `after:${afterTime}from:honestabedesigns1@gmail.com`,
        q: `after:${afterTime}from:mas@smarthop.co`,
        //maxResults: 3,
    });
    let messages = response.data.messages || [];
    while (response.data.nextPageToken) {
        response = await gmail.users.messages.list({
            userId: 'me',
            q: `after:${afterTime}`,
            pageToken: response.data.nextPageToken
        });
        messages = messages.concat(response.data.messages || []);
    }

    // get already processed emails and skip them
    // should be moved to db instead of log file
    const logFile = await getLogFile();
    const msgIds = logFile.map((l) => l.id);
    messages = messages.filter((m) => !msgIds.includes(m.id));

    const detailedMessages = await Promise.all(
        messages.map(async (msg) => {
            const fullMsg = await gmail.users.messages.get({
                userId: 'me',
                id: msg.id,
                format: "full"
            });

            return fullMsg.data;
        })
    );

    return detailedMessages;
}

async function classifyEmails(emails) {
    let responses = [];
    for (let i = 0; i < emails.length; i++) {
        const email = emails[i];
        const emailText = parseMessageBody(email.payload);
        email.rawText = emailText;
        const prompt = `
            You are an intelligent email parser for a freight shipping company. 
            You will receive the raw text of an email. Your task is to determine if the email is related to requesting a shipping quote.

            ## Step 1: Determine Email Type
            If the email is NOT a shipping quote request (for example, a sales inquiry, unrelated message, or spam), respond only with the following JSON object:

            {
                "error": "Not a shipping quote email",
                "error_code": 1
            }

            ## Step 2: Extract Structured Data
            If the email IS a shipping quote request, extract and return the following structured information in JSON:

            {
                "origin": {
                    "city": "",
                    "state": "",
                    "zip": "",
                    "address": ""
                },
                "destination": {
                    "city": "",
                    "state": "",
                    "zip": "",
                    "address": ""
                },
                "cargo": {
                    "weight_lbs": 0,
                    "pieces": 0,
                    "piece_type": "",        // "pallets" or "boxes"
                    "dimensions": {
                        "length": 0,
                        "width": 0,
                        "height": 0,
                        "unit": "inches"     // or "cm"
                    },
                    "commodity": ""          // type of goods (e.g., electronics, furniture)
                },
                "special_services": [
                    // e.g. "liftgate", "climate control"
                ],
                "pickup_date": "",          // convert to ISO format YYYY-MM-DD if provided
                "additional_notes": ""
            }

            ## Step 3: Rules
            - Only return valid JSON. Do not include explanations or text outside of the JSON.
            - Infer missing values only if clearly implied.
            - The input email body will be plain text.
            - Use lowercase keys exactly as shown.
            - Dates must be in ISO format (YYYY-MM-DD).
            - If the message appears to mention special handling liftgate or climate control include them in the 'special_services' array.
            - Leave address optional if it's not explicitly stated.

            Now, process the following email text accordingly:
            '''${emailText}'''
        `;
        const response = await client.responses.create({
            model: "gpt-5",
            input: prompt,
        });

        try {
            let parsed = JSON.parse(response.output_text);
            responses.push({
                email,
                result: parsed,
            });
        } catch (e) {
            console.error("unable to json.parse gpt response")
        }
        // let logFile = await fsAsync.readFile("logs.json");
        // logFile = JSON.parse(logFile);
        // responses.push({
        //     email,
        //     result: logFile[3].result,
        // });
    }

    return responses;
}

async function sendEmail(to, subject, body, attachment = "", fileName = "") {
    const oAuth2Client = await getOauthClient();
    const gmail = google.gmail({ version: 'v1', auth: oAuth2Client });
    const from = process.env.FROM_EMAIL;
    //to = process.env.FROM_EMAIL;
    const boundary = "boundary_" + Date.now();
    const mimeType = "application/pdf";

    let messageParts = [
        `From: ${from}`,
        `To: ${to}`,
        `Subject: ${subject}`,
        `MIME-Version: 1.0`,
        `Content-Type: multipart/mixed; boundary="${boundary}"`,
        "",
        `--${boundary}`,
        `Content-Type: text/plain; charset="UTF-8"`,
        "",
        body,
        "",
    ];

    if (attachment) {
        messageParts = messageParts.concat([
            `--${boundary}`,
            `Content-Type: ${mimeType}; name="${fileName}"`,
            `Content-Disposition: attachment; filename="${fileName}"`,
            "Content-Transfer-Encoding: base64",
            "",
            attachment,
            "",
            `--${boundary}--`,
        ]);
    }

    const rawMessage = messageParts.join("\n");

    // 5️⃣ Encode message as base64url
    const encodedMessage = Buffer.from(rawMessage)
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");


    return gmail.users.messages.send({
        userId: 'me',
        requestBody: {
            raw: encodedMessage,
        },
    });
}

function getEmailFromAddress(emailData) {
    const fromHeaderValue = emailData.payload.headers.find((h) => h.name === "From")?.value
    const match = fromHeaderValue.match(/<(.*)>/);
    return match ? match[1] : fromHeaderValue;
}

async function sendShippingQuoteEmail(emailData, result, quote) {
    const path = "output/" + quote.quote_id + ".pdf";

    await createQuotePDF(result, path);

    const fileData = await fsAsync.readFile(path);
    const attachmentBase64 = fileData.toString("base64");
    const sender = getEmailFromAddress(emailData);

    await sendEmail(sender, "Shipping Quote", "See attached for the shipping quote you requested!", attachmentBase64, quote.quote_id + ".pdf");
}

async function sendInvalidDataEmail(emailData, errors) {
    const sender = getEmailFromAddress(emailData);
    const body = `We are unable to generate a shipping quote becuase some data is invalid \n
    ${errors.join("\n")}`;

    await sendEmail(sender, "Error generating quote", body);
}

function parsedDataHasErrors(result) {
    const errors = [];
    if (!result.cargo.weight_lbs || result.cargo.weight_lbs <= 0) {
        errors.push("Cargo weight lbs is required and must be greater than 0");
    }

    if (!result.origin.zip || !result.destination.zip) {
        errors.push("origin and destination zip are required");
    }

    if (!result.cargo.dimensions || !result.cargo.dimensions?.length || !result.cargo.dimensions?.width || !result.cargo.dimensions?.height || !result.cargo.dimensions?.unit) {
        errors.push("cargo dimention width, height, length, and unit are required");
    }

    return errors;
}

async function getShippingQuote(result) {
    const quote = await axios.post(process.env.QUOTE_API_URL, {
        origin_zip: result.origin.zip,
        destination_zip: result.destination.zip,
        weight_lbs: result.cargo.weight_lbs,
        pieces: result.cargo.pieces,
        dimentions: result.cargo.dimentions,
        special_services: result.special_services,
        pickup_date: result.pickup_date,
        commodity: result.cargo.commodity,
    });
    return quote.data;
}

async function respondToEmails(results) {
    for (let i = 0; i < results.length; i++) {
        const { email, result } = results[i];
        if (!result.error_code) {
            const errors = parsedDataHasErrors(result);
            result.errors = errors;
            if (!errors.length) {
                let quote;
                try {
                    quote = await getShippingQuote(result);
                    console.log("generated quote", quote);
                    result.quote = quote;
                } catch (e) {
                    console.error("UNABLE TO GENERATE QUOTE", e?.response?.data);
                    errors.push(e?.response?.data);
                    result.errors = errors;
                }
                if (!errors.length) {
                    await sendShippingQuoteEmail(email, result, quote);
                } else {
                    await sendInvalidDataEmail(email, errors);
                }
            } else {
                await sendInvalidDataEmail(email, errors);
            }
        }
    }
}

async function getLogFile() {
    let logFile = await fsAsync.readFile("logs.json");

    try {
        logFile = JSON.parse(logFile);
    } catch (e) {
        logFile = [];
    }

    return logFile;
}

function aiResponseCleanup(results) {
    for (let i = 0; i < results.length; i++) {
        const { email, result } = results[i];
        if (result.error_code) continue;

        if (COMMODITIES_REQUIRE_CLIMATE_CONTROL.includes(result.cargo.commodity) && !result.special_services.includes("climate control")) {
            result.special_services.push("climate control");
        }

        if (result.cargo.dimensions?.unit === "cm") {
            result.cargo.dimensions.length = +(result.cargo.dimensions.length / 2.54).toFixed(2);
            result.cargo.dimensions.width = +(result.cargo.dimensions.width / 2.54).toFixed(2);
            result.cargo.dimensions.height = +(result.cargo.dimensions.height / 2.54).toFixed(2);
            result.cargo.dimensions.unit = "inches";
        }
    }
}

// todo: move to a database
async function logResults(results) {
    let logFile = await getLogFile();
    for (let i = 0; i < results.length; i++) {
        const result = results[i];
        const log = {
            id: result.email.id,
            email: result.email.rawText,
            result: result.result,
            errors: result.errors,
        };
        logFile.push(log);
    }

    await fsAsync.writeFile("logs.json", JSON.stringify(logFile, null, 2));
}

async function runEmailProcesser() {
    try {
        const emails = await getNewEmails();
        console.log(`${emails.length} new emails`);

        const results = await classifyEmails(emails);
        aiResponseCleanup(results);
        console.log("ai results", results.map((p) => p.result));

        await respondToEmails(results);
        await logResults(results);

        return results;
    } catch (e) {
        console.error(e);
    }
}

module.exports = {
    runEmailProcesser
};