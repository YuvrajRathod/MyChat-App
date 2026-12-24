# MyChat v2

MyChat is a local messaging app with Google sign-in, direct and group conversations, voice notes, file sharing and one-to-one WebRTC calls. React, Express and Socket.IO share one origin. MongoDB stores accounts, sessions, room membership, messages and attachments in `mychat_v2`.

## One-click startup on macOS

After initial setup, double-click `Run-MyChat.command` in the project folder. It checks MongoDB, starts missing local services, builds the browser client when needed and opens [MyChat](http://localhost:3001). Keep the Terminal window open. Control+C stops services started by this launcher. Running it again reuses the existing app.

Local AI is optional. Follow the AI setup below before using those features. The separate launchers remain available for starting individual services or restarting the backend.

## Local setup

Use Node.js 22 or newer and a running MongoDB instance on port 27017. Run these commands from an independent checkout of the `mychat-v2` branch. Skip setup if dependencies are already installed.

```sh
npm run setup
cp -n .env.example .env
npm start
```

Open [MyChat](http://localhost:3001). On macOS, double-click `Start-MyChat.command` to start the app or reopen a running instance. To activate backend updates, double-click `Restart-MyChat.command`. It checks the existing listener, builds the client and restarts the app on port 3001. Keep its Terminal window open. Press Control+C to stop a server you started. For a frontend-only demo run `npm run build`, open `preview.html` and select **Try the interactive demo**.

The default Google web client belongs to the original project. For a separate installation set `GOOGLE_CLIENT_ID` to your own web client ID in `.env`. Register the exact JavaScript origin `http://localhost:3001`. Changing the port or hostname changes the origin. Google login needs internet access. The server refreshes public verification keys before expiry and retries temporary failures. It rejects expired keys. On macOS, startup checks for older MyChat processes on ports 3000 and 3002. Only verified local MyChat instances are stopped.

### Accounts on this device

Open **Settings → Switch account** to select a saved account or sign in with another Google account. **Add account in a new tab** keeps the current chat open. Each tab selects its own account. Switching in the same tab clears drafts and leaves calls. Sessions created after the update last up to 30 days. Existing sessions retain their original expiry until the next sign-in. Log out of each account on shared devices. Anyone using the same browser profile can choose a saved account. Use separate browser profiles for separate people.

## Chat and calls

- Start a conversation with **+**. For groups, select multiple people and a title. Search, reply, edit, react, star or forward from the conversation. Pin, mute, archive or block from chat options.
- Switching chats preserves unsent text in memory. Reloading the tab or signing out clears drafts. Enter sends and Shift+Enter inserts a new line.
- Attach a JPEG, PNG or PDF up to 10 MB. Microphone access enables voice notes up to two minutes. In a direct call, use mute, camera and hang-up controls. The timer begins when WebRTC connects.
- On phones, use the back arrow to return to chats. Tablets have a sidebar toggle. Laptop layouts show the conversation list alongside messages.

## Optional local AI

Install Ollama or use the workspace copy under `.local/ollama`. On macOS, open `Start-AI.command` in a separate Terminal window. It starts local services when available and downloads missing Ollama models. The initial download is approximately 2.3 GB. With an existing Ollama server, run `npm run ai:setup` instead. Retry the command after a network interruption.

Use the sparkle button in a conversation. **Assistant** and **Grammar** send only the prompt or draft. **Summary**, **Reply**, **Translate** and **Semantic search** use up to the latest 50 loaded text messages matching the current view. The language model receives at most the last 12,000 transcript characters. Review suggestions before sending. Search ranks up to five matches. The assistant is single-turn.

Voice transcription is optional. With uv and Python 3.12, run the following once to install Faster Whisper and the multilingual tiny model. Relaunch the AI helper or run the second command in its own terminal.

```sh
sh server/setup-voice.sh
.local/voice/bin/python server/voice.py
```

The workspace launcher uses CPU inference to support sessions without Metal access. The defaults use Ollama on loopback port 11434 and local transcription on port 8080. Changing endpoint URLs can send conversation content or recordings to the configured host. No chats, local models, session data or private configuration are required in Git.

## Checks

| Command | Coverage |
| --- | --- |
| `npm test` | Browser build, simulated UI and calls, layout rules, API and login handling |
| `npm run test:live` | Temporary MongoDB database, authenticated Socket.IO clients, receipts, file transfer, permissions and group actions |
| `npm run test:screens` | Open [the local test page](http://localhost:3919) to send a long demo message at six viewport sizes |
| `npm run test:ai` | Run six synthetic prompts against installed models and inspect the output |

## Before deployment

This version binds to loopback. It does not import the original database. All registered accounts appear in New chat. Messages and attachments are not end-to-end encrypted. Before hosting, review access controls, retention and upload limits, configure HTTPS and secure session cookies, add the production Google origin, configure TURN for cross-network calls and keep model services private. No deployment is included.

For the optional voice integration check, place WebM and MP4 versions of the OpenAI Whisper JFK test clip in `.local/speech-test.webm` and `.local/speech-test.mp4`. Start the voice service, then run `TEST_VOICE=1 npm run test:live`. The test checks transcription through the authenticated upload route and rejects requests from a non-member.
