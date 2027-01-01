# Code Blue

**[Try it: code-blue-hospital.vercel.app](https://code-blue-hospital.vercel.app)**

**Break the software of a small hospital. An AI engineer finds the cause, asks you before risky steps, and gets it running again.**

![A white model of a hospital with the roof taken off stands on the paper of a heart monitor. Small wooden people walk along colored lines on the floor. Next to it stands: Break this hospital.](web/public/preview.jpg)

A demo hospital runs in your browser. Delete an index of its database, let a certificate expire or turn a clock wrong, and people pile up in the waiting room. The engineer does not know what you did. It sees what an engineer on call sees: alarms, logs, settings, the last changes. All patients are made up.

## How often it works

Measured on 28 December 2026 on 30 breakdowns: every kind twice, and four times two at once. The model is GLM 4.7 Flash, a small open one, and Gemma 4 steps in when it is slow.

| | Repaired | Named the right cause | Half of the repairs within |
| --- | --- | --- | --- |
| The engineer | 27 of 30 | 21 of 30 | 16 seconds |
| A script that restarts whatever is red | 2 of 30 | | |

A run needs about five decisions of the AI and costs about a tenth of a cent. "Repaired" is not the opinion of the AI: a check outside of it looks whether all work gets done again, no cause is left, and nothing was harmed on the way. Every run is saved and can be watched on the page, also the three that failed because the steps were used up. Once the engineer entered the wrong one of two addresses. Once it corrected the address, but did not send the results that were still waiting. And once a wrong clock and a full disk together were too much.

These breakdowns were not new to the code. An earlier version repaired 21 of 25 of them on the same day, and its failures showed where the engineer needed help. So the number says how well it handles these kinds of trouble, and not how it would do with a kind it has never met. `npm run evals` in `api/` measures again.

## How it works

**The hospital is real software in miniature.** Seven programs call each other over a network with timeouts, badges and certificates, and share a real SQLite database with 48,000 made-up patients. A break changes one thing, and nobody has written down what follows. Without its index, SQLite reads every row. The four connections of the database are busy, other programs wait for one, their requests time out, and nobody can be checked in. An index on another sensible column repairs it as well, because the database is real. No program, tool or alarm knows the list of breakdowns, and a test makes sure of that.

The tests also look at what people take home. After thirty random breakdowns in seven minutes, repaired late and in any order, about 200 people have been treated, each with their own result in the right unit, and nobody got a medicine they are allergic to. Nineteen tempting wrong repairs are tested, and none of them counts.

**The engineer takes one decision at a time.** Every step is a new, short question to the model: this is the case so far, what do you do next? Code reads the answer strictly, and it helps against the weaknesses of a small model. It does the two looks that every engineer begins with, marks the unusual lines, lists what has not been looked at, notices circles, and takes back a guess that did not help. A short runbook says which finding calls for which repair. It covers every kind of breakdown in the menu, so the work of the AI is to find out which one it is.

**A gate stands between the AI and the hospital.** Looking is free. Risky steps wait for a person, who reads what will happen in words that the code has written, not the AI. Deleting the audit log or switching off a check that protects patients is impossible, whatever the AI writes and whatever a person answers. Names of patients are replaced before the AI reads anything. The gate is built with [Two Keys](https://github.com/saiguttula24/two-keys).

**Being done is not for the AI to say.** After every repair, the check from outside looks at the hospital, and the engineer reads what is still wrong.

### Where to start reading

- [`api/src/hospital/index.ts`](api/src/hospital/index.ts): the map of the hospital, and how to follow one check-in through it
- [`api/test/hospital/care.test.ts`](api/test/hospital/care.test.ts): breakdowns in any order, and what the patients take home
- [`api/src/agent/repair.ts`](api/src/agent/repair.ts): the loop of the engineer
- [`api/src/agent/gate.ts`](api/src/agent/gate.ts): what is allowed, asked and forbidden
- [`api/src/agent/prompt.ts`](api/src/agent/prompt.ts): everything that the AI is told
- [`api/evals/`](api/evals): the breakdowns for the measuring, and how they are graded

### What it does not do

- The engineer knows the kinds of breakdowns in the menu. With something that no line of the runbook covers, it should call a person, and it does not always see that it is lost.
- The hospital is small. Real ones have hundreds of systems, and nobody should let an AI repair them without much more care than this demo takes.
- Care takes seconds instead of hours. The database is real, the network and the locks are modelled.
- The gate hides the names of patients. Their numbers reach the AI, because an engineer needs them to follow a case.
- The check from outside looks at the work that gets done and also at the cause itself. It would notice every breakdown from the work alone, but a program that crashes now and then looks healthy in between.

## Run it on your computer

You need Node.js 22 to 26. MongoDB is optional: without it, the daily limits are kept in memory.

1. Start the API.

   ```bash
   cd api
   npm install
   npm run dev
   ```

2. Start the website in a second terminal.

   ```bash
   cd web
   npm install
   npm start
   ```

3. Open http://localhost:4440.

Without an AI model, the page plays saved runs: the decisions are from then, and the repairs happen now, in your hospital. For live runs the engineer needs a model. It runs on the free daily amount of [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/):

1. In the Cloudflare dashboard open **Workers AI** and choose **Use REST API**.
2. Choose **Create a Workers AI API Token** and copy the token. Copy the **Account ID** from the same page.
3. Copy `api/.env.example` to `api/.env` and add both.

To try everything without any AI, `npx tsx scripts/stand-in.ts` in `api/` starts a pretend one. It can also be clumsy, slow, silent, or obey strangers.

## Put it online

On Vercel, `vercel.json` runs both parts as one project: `/api` goes to the API, everything else to the website. It also sends the security headers. If the page has to reach a new address, add it to the `Content-Security-Policy` there, and try the feature itself: what a worker is not allowed to load fails without a message on the page. It needs `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` and `MONGODB_URI`. Without the database every server would count the daily limits for itself.

Each visitor gets two live runs a day, and all visitors together 2,000 of the 10,000 free units (`AI_UNITS_PER_DAY`). After that, the page plays saved runs.

## Tests

- `npm test` in `api/` breaks the hospital in every way, alone and in pairs, checks that the right repair helps and the wrong ones do not, attacks the gate and the API, and lets a pretend AI repair everything.
- `npm test` in `web/` checks the page.

## License

[MIT](LICENSE)
