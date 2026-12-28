# START HERE (yeh file aapke liye hai, agent ke liye nahi)

## Kaise chalana hai
1. Is folder ko VS Code mein kholo aur branch `build/full` par raho.
2. Agent `AGENTS.md` ke naye rules (D-31) ke hisaab se Stages 1 se 5 bina ruke
   complete karta hai aur har task ke baad ek local commit banata hai.
3. Push, merge, deploy ya `main`/`master` par change sirf aapki approval ke baad
   hoga.

## Continue prompt (agar naya session kholo)
```text
Read AGENTS.md, PROGRESS.md and docs/08-DECISIONS.md. Continue building Stages
1 to 5 on branch build/full from the next unchecked task without stopping
between tasks or stages. Make one local commit per finished task and never push,
merge, deploy or change main/master.
```

## Status check prompt
```text
Read AGENTS.md and PROGRESS.md. Tell me the current stage, the last
finished task and the next task. Do not change any file yet.
```

## Agent atak jaye to
```text
Stop editing. Show the exact error, the root cause, and the smallest fix.
Do not change a test or a fixture to make it pass.
```

## Aapke kaam (agent nahi kar sakta — WAITING FOR USER)
- [ ] 3 shop owners se baat karo (owner check ab Stage 4 ko block nahi karta, par launch ke liye zaroori hai).
- [ ] Permission lekar ek order file lo. Naam, phone, email aur address hata do.
- [ ] Stage 2 ka sample owners ko dikhao aur pucho: "Kya yeh problem aapki shop mein sach mein hoti hai? Kya aap koi rule badloge?"
- [ ] Jawab PROGRESS.md ke "Owner feedback" mein likho.
- [ ] Claude API key aur spending limit set karo, phir live extraction, replay aur benchmark chalao.
- [ ] Upstash Redis, Sentry aur Vercel accounts connect karo.
- [ ] Kisi doosre insaan se 10 closed benchmark sets likhwao.
- [ ] Final build review karke deployment approve karo aur 2-minute video record karo.
