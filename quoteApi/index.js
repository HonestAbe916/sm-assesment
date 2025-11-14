const express = require('express');
//const moment = require('moment');
const quoteController = require("./quoteController.js");
require('dotenv').config();

const app = express();
const port = process.env.PORT;

app.use(express.json()); // For parsing JSON request bodies
app.use(express.urlencoded({ extended: true })); // For parsing URL-encoded request bodies

app.use("/api/v1/quote", quoteController);

app.listen(port, () => {
    console.log(`Example app listening on port ${port}`)
})
