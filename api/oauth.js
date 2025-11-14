const { google } = require('googleapis');
const fsAsync = require('fs').promises;

let cachedOauth = null;

async function getOauthClient() {
    if (cachedOauth) {
        return cachedOauth;
    }

    const credsFile = await fsAsync.readFile('credentials.json');
    const credentials = JSON.parse(credsFile);
    const { client_secret, client_id, redirect_uris } = credentials.web;
    const oAuth2Client = new google.auth.OAuth2(
        client_id,
        client_secret,
        redirect_uris[0] // e.g. http://localhost:3000/oauth2callback
    );

    let tokens = await fsAsync.readFile('tokens.json')
    if (tokens) {
        tokens = JSON.parse(tokens);
        oAuth2Client.setCredentials(tokens);
        cachedOauth = oAuth2Client;
    }

    return oAuth2Client;
}

module.exports = { getOauthClient };