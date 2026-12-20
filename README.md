# Unmasked

A two-player guessing game with anime and video game characters. You each secretly pick someone from the board, then ask each other yes-or-no questions out loud until one of you works out who the other picked.

**[Play it here](https://guesswho-murex.vercel.app)**. It runs in the browser, with nothing to install and no sign-up.

![A game in progress on a laptop and a phone](docs/media/play.gif)

## How to play

1. Open the site, type your name and **create a lobby**. You'll get a four-letter code.
2. Send the code or the invite link to a friend. They open the site and **join** with it.
3. Choose which series to play with. You can mix several, and pick how many characters go on the board (50 by default).
4. Each of you picks a **secret character** and locks it in. Neither of you can see the other's pick.
5. Ask each other questions out loud, on a call or in the same room. *"Do they have white hair?" "Are they a villain?"*
6. **Tap a character to rule them out**, and tap again to bring them back. Your board is only on your screen.
7. When someone makes a guess, the host hits **Reveal** and both characters appear on both screens.

Then hit **Play again** for a fresh board.

![Creating and joining a lobby](docs/media/join.gif)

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
| Marvel | 50 heroes |
| Overwatch | All 55 heroes |
| Deadlock | All 44 heroes |

When you mix series, the board is split evenly between them and a new random set is drawn every round.

<p>
  <img src="docs/media/lobby.jpg" alt="The lobby, with three series selected and the board set to 50 characters" width="66%">
  <img src="docs/media/board-phone.jpg" alt="The board on a phone" width="30%">
</p>

![The reveal at the end of a round](docs/media/reveal.jpg)

## Good to know

- It works on phones, tablets and computers. Two people on any mix of devices can play together.
- The two browsers connect directly to each other. The site records an anonymous round ID when the host starts play with both players connected so the admin can see how many rounds have started.
- Refreshing the page or losing your connection for a moment won't end the game. You'll be put back where you were.
- The talking happens outside the game, so it's best played on a call or sitting together.

---

Character art comes from each series' fan wiki and belongs to its creators. Unmasked isn't affiliated with any of them.

Want to run it yourself or add a series? See the [developer notes](docs/DEVELOPMENT.md).
