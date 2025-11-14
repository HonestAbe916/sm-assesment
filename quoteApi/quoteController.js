const express = require("express");
const router = express.Router();
const axios = require("axios");
const moment = require("moment");
const crypto = require("crypto");

async function getTravelData(origin_zip, destination_zip) {
    const params = {
        origins: origin_zip,
        destinations: destination_zip,
        units: "imperial", // use "metric" for km
        key: process.env.API_KEY,
    };
    const url = "https://maps.googleapis.com/maps/api/distancematrix/json";

    let data;
    try {
        const res = await axios.get(url, { params });
        data = res.data;
    } catch (e) {
        throw new Error("Something went wrong");
    }

    let results = data?.rows?.[0]?.elements?.[0];
    if (results?.status !== "OK") {
        throw new Error("Invalid Zip Code");
    }

    return results;
}

function getRandomNumber(max, min) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

router.post("/", async (req, res) => {
    const {
        origin_zip,
        destination_zip,
        weight_lbs,
        pieces,
        dimentions,
        special_services,
        pickup_date,
        commodity
    } = req.body;

    if (!origin_zip || !destination_zip || !weight_lbs || !pieces) {
        return res.status(400).send("origin_zip, destination_zip, weight_lbs and pieces are required fields");
    }

    // if (!dimentions || dimentions.length || !dimentions.width || !dimentions.height) {
    //     return res.status(400).send("dimentions legth, width and height are required fields");
    // }

    if (weight_lbs > 80000) {
        return res.status(400).send("max weight is 80,000 lbs");
    }

    try {
        const travelData = await getTravelData(origin_zip, destination_zip);

        const base_rate = getRandomNumber(500, 1000);
        const fuel_surcharge = getRandomNumber(100, 200);
        let liftgate_fee = 0;
        const insurance = getRandomNumber(50, 100);

        if (special_services?.includes("liftgate")) {
            liftgate_fee = getRandomNumber(50, 75);
        }

        const results = {
            quote_id: `QT-${crypto.randomInt(10000000, 100000000)}`,
            total_cost: (base_rate + fuel_surcharge + liftgate_fee + insurance).toFixed(2),
            breakdown: {
                base_rate: base_rate.toFixed(2),
                fuel_surcharge: fuel_surcharge.toFixed(2),
                liftgate_fee: liftgate_fee.toFixed(2),
                insurance: insurance.toFixed(2)
            },
            transit_days: travelData.duration.text,
            equipment_type: "dry_van",
            valid_until: moment().add(7, 'days').toDate(),
            terms: "Payment due upon delivery",
        };
        console.log(results);
        return res.json(results);
    } catch (e) {
        return res.status(400).send(e.message);
    }
});

module.exports = router;