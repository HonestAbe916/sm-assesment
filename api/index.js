const express = require('express');
const { google } = require('googleapis');
const fsAsync = require('fs').promises;
const { getOauthClient } = require("./oauth");
const { runEmailProcesser } = require("./emailProcessor");
require('dotenv').config();

const app = express();
const port = process.env.PORT;

app.get('/inbox', async (req, res) => {
    const results = await runEmailProcesser();
    return res.json(results);
});

app.get('/auth', async (req, res) => {
    const SCOPES = ['https://www.googleapis.com/auth/gmail.modify', 'https://www.googleapis.com/auth/gmail.send'];
    const oAuth2Client = await getOauthClient();
    const authUrl = oAuth2Client.generateAuthUrl({
        access_type: 'offline',
        scope: SCOPES,
    });
    res.redirect(authUrl);
});

app.get('/oauth2callback', async (req, res) => {
    const { code } = req.query;
    const oAuth2Client = await getOauthClient();
    const { tokens } = await oAuth2Client.getToken(code);
    oAuth2Client.setCredentials(tokens);

    await fsAsync.writeFile('tokens.json', JSON.stringify(tokens));

    res.send('Authentication successful! You can now send and receive emails.');
});

app.listen(port, () => {
    console.log(`Example app listening on port ${port}`)
})

runEmailProcesser();
setInterval(() => runEmailProcesser(), 10 * 60 * 1000)
