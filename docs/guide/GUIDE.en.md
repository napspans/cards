# Rules for creating decks

English | [日本語](GUIDE.ja.md) | [简体中文](GUIDE.zh-CN.md) | [한국어](GUIDE.ko.md)

This guide is for AIs such as Claude that create cards and add decks to Swipe-O-Matic. The README explains how Cards works. This guide covers what to write and how to add it. Adapt it to your workflow as needed.

A collection of cards is a deck. Each item is a card. The person who answers is the owner.

## The most important rule
Assume the owner remembers nothing about the earlier conversation or design when swiping through cards. Each card must stand on its own and make clear what it is about and what approval would decide.

## When to create cards
- Create cards only when the owner asks you to. Otherwise, ask in the conversation.
- After creating the cards, report only the deck name and card count in the conversation. Wait for the owner to ask before retrieving answers.

## How to group cards into decks
| Item | Rule |
|---|---|
| `project` | A broad area of work, such as a repository or job name. The name `見本` (sample) is reserved for the sample deck. |
| `session` | The topic. Choose a name the owner will recognize in notices and in the deck list. |
| One deck | One topic. Continue the same topic by adding cards under the same `project` and `session`. |

- When notices are configured, creating a deck triggers a notice. Adding cards to an existing deck does not. Changing even one character in the name creates a different deck and triggers a notice. Check the current names before adding cards. On the server, use `cards.js piles`. In the artifact, list `cards`.
- Use the same names to add new questions to a completed deck later. Completed cards are hidden from the list.

## What belongs on a card
| Use a card for | Leave off cards |
|---|---|
| Decisions that depend on the owner's preferences or policy | Questions you can answer through research or by applying established criteria |
| Questions the owner can answer now, with all prerequisites settled | Questions that depend on another card's answer. Add those in a later batch once you have the answer. |
| Decisions about direction, such as which form to use or whether to include something | Permission to act, such as building or applying a change, sending something externally, or moving money. A card answer does not grant permission. |
| Decisions you can state briefly | Discussions that require a long explanation. Have those in the conversation. |

- Keep credentials and sensitive numbers, including passwords, tokens, and account or card numbers, off both sides of the card.
- Keep sensitive matters, such as performance evaluations or health, out of card titles and deck names if they would be a problem in notices or in someone else's view. Notices show only the deck name.

## Writing the front (what the owner sees)
Use each card for one decision. If there are several options, choose one recommendation and state what a swipe to the right will decide.

| Field | Key | Rule |
|---|---|---|
| Title | `title` | Name both the subject and the decision, as in “Festival meetup time”. Avoid bare field names such as “Meetup time” and step numbers such as “3-8 …”. Keep the title the same during rework. |
| Decision statement | `question` | State what a right swipe decides so the statement makes sense on its own, as in “Festival meetup at 10 a.m.” Include the subject, such as the festival or a children's booth, and every detail approval settles, including counts, times, conditions, breakdowns, and prices. Use a statement. Aim for 26 characters or fewer and at most two lines. Required. |
| If approved | `yes_means` | Express the statement as a full sentence, such as “Set the meetup time for festival volunteers to 10 a.m.” Include only decisions already in the statement. Aim for 60 characters or fewer and at most two to three lines. |
| Context | `premise` | Give the prerequisites and background in two to four sentences. Explain the current situation, what will change, and why the decision is needed now. The owner can open it with the “Context” button at the bottom right. Include it on every card. |
| Reasons | `reasons` | Give up to three brief facts supporting the recommendation. |
| Reason buttons | `reject_reasons` | Provide three reasons for answers other than Approve. Address likely objections to this specific card, such as “Too few”, “Too many”, or “Decide later”. These guide rework, so avoid generic reasons such as “Wrong”. The page adds “I don't understand the context” to every card. |
| Details | `detail_html` | Include tables or screen previews. Always include a screen preview when asking how an interface should look. Scripts do not run. |

- Use the statement to say what will be decided. If a decision from “If approved” is missing, add it to the statement. To fit the character limit, drop unnecessary words and use compact phrases.
  | Before | If approved | After |
  |---|---|---|
  | Meet at 10 a.m. | Set the meetup time for festival volunteers to 10 a.m. | Festival meetup at 10 a.m. |
  | Postpone a day if it rains | If it rains at 7 a.m. on festival day, move the festival to Sunday. If it rains on Sunday too, cancel it. | Festival day rain at 7 a.m. moves it to Sunday |
  | Set up six booths | Set up six booths in total, four for food and two for games. | Four food booths and two game booths |
  | End the festival at 5 p.m. | Close the booths at 5 p.m. and finish cleanup by 6 p.m. | Festival ends at 5 p.m., cleanup by 6 p.m. |
- Avoid negative wording such as “Do not use” or “Stop doing”, which makes the meaning of approval ambiguous. To recommend dropping something, say “Remove X” so approval has a single clear meaning.
- Avoid an “A or B” statement because it cannot be answered with a right or left swipe. State the recommended option and put the other in the options on the back.
- Avoid internal shorthand and symbols, such as option keys `a` and `b`, step numbers, or bare filenames.
- Short references such as “the current screen” and “the previous screen” are fine on the front where space is limited. Name the specific screens in Context and on the back.
- Cards appear in the order you add them. Put major decisions that other questions depend on first, and details of personal preference later.

## Writing the back (for rework and for the owner to read)
For Reject and Right direction, the rework worker (Claude) reads only the back to create the next version. The worker has no tools or access to other files or the conversation. Include enough information on the back for it to reconstruct what the card is about if it comes back for revision.

The owner can also tap the card to flip it and read the back. Use plain sentences and avoid shorthand intended for the worker.

| Field | Key | Rule |
|---|---|---|
| Purpose | `purpose` | Explain what the card decides, how it fits into the larger effort, and why the decision is needed now. Write two or three sentences for someone unfamiliar with the feature or situation. If the owner answers “I don't understand the context”, the worker uses this field to expand the context. |
| Options | `candidates` | A list of `{"key", "summary", "shown"}` entries. A rejection advances to an option the owner has yet to see, so include at least two alternatives in addition to the recommendation. Rework can run up to three times. Make each `summary` detailed enough to write the front from it alone. Set `shown` to `true` only for the option presented on the front. |
| Why this option | `rationale` | Explain why you chose the option on the front and why the others rank lower. |
| Fixed constraints | `constraints` | Record fixed requirements and constraints with specific numbers and names so reworked versions respect them. Spell out anything referred to briefly on the front, such as “the current screen”. |
| Sources | `sources` | List the source files or pages to consult again when collecting answers. |
| Prerequisite cards | `depends_on` | Usually empty. If a card has a prerequisite card, keep the two out of the same batch. |

- Set the card's `candidate` to the `key` of the option on the front.
- If there is truly only one option and the choice is whether to include it, list “Leave it out” and “Include it in a different form” as alternatives.

## Input format
```json
{
  "project": "Neighborhood association",
  "session": "Festival preparations",
  "origin": {"sibling": "Claude"},
  "cards": [
    {
      "candidate": "a",
      "front": {
        "title": "Festival meetup time",
        "question": "Festival meetup at 10 a.m.",
        "yes_means": "Set the meetup time for festival volunteers to 10 a.m.",
        "premise": "The neighborhood festival starts at 1 p.m. on Saturday. The eight volunteers still need to decide when to meet. Setting up the tents and tables took two hours last year.",
        "reasons": ["Allows two hours for setup and one hour for lunch", "Avoids the morning train rush"],
        "detail_html": "",
        "reject_reasons": ["Meet earlier", "Meet later", "Decide later"]
      },
      "back": {
        "purpose": "Set a meetup time for the eight volunteers preparing the neighborhood festival.",
        "candidates": [
          {"key": "a", "summary": "Meet at 10 a.m. Allow two hours for setup and one hour for lunch.", "shown": true},
          {"key": "b", "summary": "Meet at 9 a.m. Set up at a relaxed pace and have lunch early.", "shown": false},
          {"key": "c", "summary": "Meet at 11 a.m. Everyone eats lunch before arriving.", "shown": false}
        ],
        "rationale": "Setup took two hours last year, so a 10 a.m. meetup leaves time for lunch before the 1 p.m. start. A 9 a.m. meetup means an early start for many people. At 11 a.m., a delay could cut into the festival.",
        "constraints": ["The festival starts at 1 p.m.", "Eight volunteers handle setup", "The venue is the park plaza"],
        "sources": ["Last year's setup records"],
        "depends_on": []
      }
    }
  ]
}
```
- The required fields are `project`, `session`, `origin.sibling` (the name of the AI that created the cards), and `front.question` on each card. If any is missing, the entire import fails with an error.
- IDs, timestamps, and version numbers are assigned on import, so omit them.
- Discard the input JSON after importing it.

## Checklist before adding cards
- [ ] The owner asked for cards.
- [ ] You checked for an existing deck on the same topic and will reuse its names if it exists.
- [ ] Someone who remembers nothing about the conversation can read any card on its own and understand the subject and decision.
- [ ] Each title identifies both the subject and the decision without step numbers or internal shorthand.
- [ ] Each decision statement uses a declarative sentence and says what approval decides. It includes the subject and all decisions in “If approved”, including counts, times, conditions, breakdowns, and prices.
- [ ] Each card includes Context. Cards that ask how an interface should look include a screen preview in Details.
- [ ] Every card can be answered with Approve or Reject and settles only one decision.
- [ ] No card asks for permission to act.
- [ ] No card changes based on another card's answer.
- [ ] The back has at least three options and gives the worker enough information to write the next version on its own. The owner can also understand the back.
- [ ] No credentials or sensitive numbers are included.

## Add cards
- Server version. Run `node cards.js push <input JSON>`, then use `node cards.js piles` to check the card count.
- Archive a deck with `node cards.js shelve --project P --session S` and restore it with `node cards.js unshelve --project P --session S`. Run `node cards.js piles --json` to see archive times.
- Artifact version. Follow “Add cards” in the [instructions for Claude](../artifact/SETUP.en.md).
