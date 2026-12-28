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
- [ ] Stage 4 se pehle 3 shop owners se baat karo. Stage 1 se 3 iske liye nahi rukenge.
- [ ] Permission lekar ek order file lo. Naam, phone, email aur address hata do.
- [ ] Stage 2 ka sample ready ho jaye, to owners ko wahi dikhao.
- [ ] Owner se pucho: "Kya yeh problem aapki shop mein sach mein hoti hai? Kya aap koi rule badloge?"
- [ ] Jawab PROGRESS.md ke "Owner feedback" mein likho.
- [ ] 3 mein se kam se kam 2 owners bolein ki problem asli hai, tabhi Stage 4 shuru karo. Warna ruko aur plan par dobara socho. "Rule badloge?" ka jawab sirf success measure hai, gate nahi.
- [ ] Har stage ke baad result dekho. Theek lage to approve karo, tabhi agla stage shuru hoga.
- [ ] Stage 3 se pehle Claude API ka spending limit tay karo.
