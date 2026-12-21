# Unmasked

Guessing games with anime and video game characters, played with friends in the browser. There are two so far: **Unmasked** for two players and **Trace** for two to five.

**[Play it here](https://guesswho-murex.vercel.app)**. There's nothing to install and no sign-up. One person makes a lobby and sends the code to everyone else.

![The game picker: Unmasked, Trace and a third game on the way](docs/media/hub.jpg)

## Unmasked · 2 players

You and a friend each pick a secret character from the same board, then take turns asking yes-or-no questions out loud until one of you guesses who the other picked.

![Unmasked: setting up a lobby, picking characters and ruling them out, on a laptop and a phone](docs/media/unmasked.gif)

1. Type your name and **create a lobby**. You'll get a four-letter code and an invite link to send.
2. Choose which series to play with. You can mix as many as you like and set how many characters go on the board.
3. Each of you picks a **secret character** and locks it in.
4. Ask questions out loud, on a call or in the same room. *"Do they have white hair?" "Are they a villain?"*
5. **Tap a character to rule them out**, and tap again to bring them back. Only you can see your board.
6. When someone makes a guess, the host hits **Reveal** and both picks show up on both screens.

## Trace · 2–5 players

One player is the clue giver. They pick a secret character and give clues by naming other characters: *"similar to Gojo"* or *"different from Luffy"*. It's up to everyone else to work out what the clue is about, whether that's the hair, the powers or the job. Each player gets one guess per clue, and the first right guess wins the round.

![Trace: the clue giver sends clues on a laptop while a guesser rules out characters and guesses on a phone](docs/media/trace.gif)

1. Create a lobby and invite up to four people.
2. The host picks the series, the board size and who gives the clues first.
3. The clue giver locks in a secret character from the board.
4. Each turn they choose any character from the chosen series, even one that isn't on the board, and say whether the secret is **similar to** or **different from** them.
5. Everyone else rules out faces on their own board, then makes one guess. A wrong guess shows a red ×, and the next clue follows.
6. Whoever guesses right first gets the point, and the host picks the next clue giver.

## The characters

| Series | On the board |
| --- | --- |
| Jujutsu Kaisen | 50 most popular characters |
| Chainsaw Man | 30 most popular characters |
| Naruto | 50 most popular characters |
| Bleach | 50 characters |
| Demon Slayer | 49 characters |
| One Piece | 50 characters |
| Frieren | 50 characters |
| Hunter x Hunter | 40 characters |
| Attack on Titan | 50 most popular characters |
| Marvel | 50 heroes |
| Overwatch | All 55 heroes |
| Deadlock | All 44 heroes |

Both games use the same characters. When you mix series, the board is split evenly between them, and a new random set is drawn every round.

## Good to know

- It works on phones, tablets and computers, and people on different devices can play together.
- The lobby fits on one screen at any size, so nobody has to scroll to find the start button.
- Players' browsers connect directly to each other. Your secret character never leaves your browser until it's revealed.
- Refreshing the page or dropping your connection for a moment won't end the game. You'll be put back where you were.
- All the talking happens outside the game, so it's best played on a call or in the same room.
- In Unmasked, the site records an anonymous round ID when the host starts play with both players connected, so the admin can see how many rounds have started. Trace doesn't send anything to the site.

---

Character art comes from each series' fan wiki and belongs to its creators. This project isn't affiliated with any of them.

Want to run it yourself or add a series? See the [developer notes](docs/DEVELOPMENT.md).
