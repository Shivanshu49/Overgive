# START HERE (yeh file aapke liye hai, agent ke liye nahi)

## Kaise chalana hai
1. Is folder ko VS Code mein kholo.
2. Terminal mein `git init` chalao, phir apna coding agent kholo.
3. Neeche wala prompt paste karo.
4. Agent ek task karega, tests chalayega, diff dikhayega aur ruk jayega.
5. Diff theek lage to "approved, commit" likho. Phir "next task" likho.

## Pehla prompt
```text
Read AGENTS.md completely. Then read PROGRESS.md and the stage file it
names. Do only the first unchecked task. Run its checks. Update
PROGRESS.md, show me the diff, and stop. Do not commit.
```

## Har agla task
```text
Next task. Follow AGENTS.md. Stop after one task and show the diff.
```

## Naya chat kholo to
```text
Read AGENTS.md and PROGRESS.md. Tell me the current stage, the last
finished task and the next task. Do not change any file yet.
```

## Agent atak jaye to
```text
Stop editing. Show the exact error, the root cause, and the smallest fix.
Do not change a test or a fixture to make it pass.
```

## Aapke kaam (agent nahi kar sakta)
- [ ] 3 shop owners se baat karo.
- [ ] Permission lekar ek order file lo. Naam, phone, email aur address hata do.
- [ ] Stage 1 ke baad owner ko report dikhao aur pucho: "Kya yeh pata tha? Kya aap koi rule badloge?"
- [ ] Jawab PROGRESS.md ke "Owner feedback" mein likho.
- [ ] 3 mein se 2 owners "haan" bolein, tabhi Stage 3 shuru karo.
