# Undercover Online

A multiplayer version of the Undercover party game. Each player joins a room on their own device. The server deals private words, coordinates clue turns and votes, reveals eliminations, and tracks series scores.

## Play locally

Install Node.js 20 or newer. In this folder, run:

```sh
npm start
```

Open `http://localhost:10000` on the same computer. Localhost is only for local testing. To play worldwide, deploy the server to a public web service.

Run the automated multiplayer checks with `npm test`.

## Publish on Render

1. Extract the ZIP. Create a GitHub repository and upload the contents of this folder to its root. `package.json` and `server.cjs` should be at the root.
2. In Render, choose **New → Web Service**, then connect that repository.
3. Choose Node. Set the build command to `npm install` and the start command to `npm start`.
4. Deploy. Render supplies a public `onrender.com` address after the service starts.
5. Open that address, create a room, and share the invite link or six-character code. At least three people are needed.

Render's current instructions are at https://render.com/docs/deploy-node-express-app and https://render.com/docs/web-services. This project uses Node's built-in modules and has no third-party dependencies. It needs a running web service. Uploading just the HTML to a static host will not run multiplayer.

## Playing

The host sets the number of undercovers, optional Mr. White, and word category. Everyone privately reveals their card and marks ready. Players take turns typing clues, then privately vote. Ties eliminate nobody. If Mr. White is eliminated, they get one guess at the civilians’ word. The host advances rounds and starts rematches.

Players earn one point per voting round survived and three bonus points for a team win. The series scoreboard stays with the room. The host can return everyone to the lobby if a player disconnects, then remove that player and start again.

## Hosting limits

This version keeps rooms and scores in the server’s memory. A server restart clears them. Inactive rooms expire after six hours. Run one server instance so all players share the same room state. Durable accounts, a database, and multiple server instances are not included.
