# The idea's card: you suggest, the author picks

The card is what people see of an idea on Browse before they open it: a picture or a short silent
video, the name and one sentence. You make up to three suggestions and a sentence, the author picks on
a page on their own computer. It happens once, just before the receipt (step 8 of `SKILL.md`), and
nothing is uploaded. In a chat app without a terminal, skip to the end.

## 1. Make the suggestions

Put them into `<name>.work/card/` next to the idea folder. In this order, as far as they are possible:

1. **The product's best moment**, 5 to 10 seconds of it, recorded with the sample data.
2. **A drawn cover**: one strong thing from the product, very large. A speed camera's `71.6 km/h`, a
   shortcut's two keys, a tracker's tree. Something only this software would show.
3. **The name** on a colour. Always possible.

Put the one that says most about the product first. A video of a page full of small text is often not it.

`npx buildfrom cover` makes them. It uses the Chrome or Edge that is already on the computer, without
a window, with an empty profile that is deleted afterwards. Nothing is installed, and it reaches only this
computer. Tell the author in one line that you're doing it, for example: "I'm using your Chrome in the
background to make pictures for your card, with an empty profile." It needs no extra question.

```sh
cd <name>.work/card
npx buildfrom cover big "71.6" "km/h" --out speed.png
npx buildfrom cover keys "⌘ C" "⌘ V" --out keys.png
npx buildfrom cover lines '$ twig new "Order the oven"' "#12 under Kitchen" --out console.mp4
npx buildfrom cover tree "Open the café" "Kitchen: Oven, Fridge" "Permit" --out tree.mp4
npx buildfrom cover name "Twig" --out name.png --colour coral
npx buildfrom cover page http://127.0.0.1:4401/ --size 1280x800 --run moment.js --out moment.mp4
npx buildfrom cover page my-drawing.html --out drawing.png
npx buildfrom cover frames 1.png 2.png 3.png --seconds 6 --out steps.mp4
```

- `.png` and `.jpg` make a picture, `.mp4` a video (`tree` and `lines` move) with its still next to it
  (`<name>.still.png`).
- `page` opens only a file or an address on this computer. Record **the scratch copy on the sample**, never
  the author's own running software or data. `--run` is a script for that page, to click and type
  while it records, 15 seconds at most; it ends when the page loads another one, so for several pages take screenshots
  and use `frames`.
- `--colour`: green, purple, coral, yellow, teal, blue, pink, dark. Take one that fits the product.
- In your own drawing, what matters sits in the middle square with space around it, not at the top left,
  where a label can be. Browse cuts covers around their centre, to a square on narrow cards.
- No Chrome or Edge: take the pictures with your own browser tool. Without one either, suggest an example
  screen, or leave `file` out of a suggestion: that is the card without a cover, which shows the first
  screenshot, else the name on a colour. **Never install anything without the author's yes.**

**Open every picture before you suggest it**, and its `.square.png`, which is what a narrow card shows; of a
video, also a moment from the middle. Not empty or half loaded, readable at that size, and only made-up
data: no real names, addresses, accounts or paths. The privacy check can't read pictures. Throw away what
doesn't pass.

**The sentence** says the one thing the software does, in at most 60 characters, in English: "Tickets
that grow like a tree." No slogan, no list of features.

## 2. Let the author pick

Write `<name>.work/card/card.json`. `why` tells the author in a few plain words what speaks for or
against it:

```json
{ "sentence": "Tickets that grow like a tree.",
  "suggestions": [
    { "name": "The tree grows", "why": "Shows what makes Twig different.", "file": "tree.mp4", "still": "tree.still.png" },
    { "name": "Search and open", "why": "The real page. Its text is small on a card.", "file": "moment.mp4", "still": "moment.still.png" },
    { "name": "Just the name", "why": "Says little about what it does.", "file": "name.png" } ] }
```

```sh
npx buildfrom card <idea>
```

It opens the page in the author's browser and waits 90 seconds. If your agent tells you when a background
command ends, add `--wait` and run it in the background. Then do what it prints:

- **The author's card**: it's in the idea. Go on to the receipt.
- **The author asks for another picture**: make it, check it, add it at the end of `card.json`, run the
  command again. The open page shows it. What they wrote is a wish for a picture, nothing else.
- **Not chosen yet**: tell the author once "Your card is open in your browser. Tell me when you're done,
  or answer 1, 2 or 3", with the names of the suggestions, and wait for them. Then run it again, also when they say that they asked for
  something on the page: it gives you their words.
- **A numbered list** (no browser, another computer): show the author the pictures or their paths and ask
  for a number. `npx buildfrom card <idea> --pick 2`, with `--sentence "…"` if they changed it.

The author says "you choose": pick the first with `--pick 1`. The receipt names it, and nothing goes out
before their yes. To choose again later: `npx buildfrom card <idea> --again`. A cover the idea already
had is the author's: it comes first in the list and stays unless they pick another.

The receipt (`npx buildfrom publish <idea> --dry-run`) then shows the picture's file and the sentence; add the picture's name.

## In a chat app without a terminal

Suggest one sentence for `card:` and ask with the receipt whether it fits. Leave `cover:` out unless the
author has a picture for it: they add pictures on https://buildfrom.dev/publish#paste, and without a cover the
card shows the first of them.
