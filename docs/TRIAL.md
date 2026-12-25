# Trial guide

**Question:** does handling cables help people organize a diagram, or is it only fun?

**Who:** three to five people who draw diagrams at work or in their studies, such as developers,
engineering students or network administrators. One at a time. Plan an hour, and do it yourself first.

## Before each session

- Run `pnpm build`, then `pnpm preview`. Open http://localhost:4173 in a private window, so that
  everyone starts empty. Closing that window deletes their work.
- Open the tool they normally use as well, and have a mouse ready. Every second person starts there.
- Say: "I'm testing the app, not you. Say what you think as you go."
- Let them play with the "Office network" example for three minutes, so the novelty wears off a little.
  Then choose "New workspace" in the menu at the top left, and "Rename" it to P1, P2 and so on.
- Show them one thing: to start another cable from a port in use, press the half of the port inside
  the box. Pressing the plug takes hold of the cable that is already there.

## The task, once in each tool

Read this out and give them a copy of the first table only. The second one has the answers.

> A bike repair shop wants a picture of how its systems connect. Each row says what sends something to
> what.
>
> 1. Draw it.
> 2. Take up to five minutes to arrange it so that a new colleague understands it.
> 3. Answer two questions from your drawing.

| From       | To                                  |
| ---------- | ----------------------------------- |
| Website    | Bookings                            |
| Phone app  | Bookings                            |
| Front desk | Bookings, Payments, Stock           |
| Bookings   | Calendar, Messages, Payments, Stock |
| Payments   | Bank, Messages, Reports             |
| Stock      | Reports, Supplier                   |
| Supplier   | Messages                            |
| Calendar   | Reports                             |

| Ask in the first tool                                       | Ask in the second tool                                   |
| ----------------------------------------------------------- | -------------------------------------------------------- |
| What sends to Messages? _Bookings, Payments, Supplier_      | What sends to Reports? _Calendar, Payments, Stock_       |
| What lies between Phone app and Supplier? _Bookings, Stock_ | What lies between Website and Bank? _Bookings, Payments_ |

## Write down

- For each tool: minutes to draw, seconds to answer, wrong answers, and where they got stuck.
- Each cable they pulled, clipped or bundled, and why: to make something clearer, or to play.
- Whether they pressed Untangle, and what they changed after it.
- Save the drawing with "Export as a file" in the same menu. Don't record names.

## Ask afterwards

1. Which of your two drawings would you give a colleague? Why?
2. Show me a cable you moved. What were you after?
3. When did the cables get in your way?
4. What did you look for and not find?
5. Which drawing of your own would you make in this? Which one wouldn't you?

A week later: have you had a drawing since then that you wanted to make in Untangle? Which one?

## What the result means

Cables help if more than half of the people moved, clipped or bundled them to make something clearer,
would hand over the Untangle drawing, and answered at least as well as in their usual tool. If they
only pressed Untangle, the automatic layout helps and the cables don't. If they only played, it is fun.
Compliments don't count. Five people give a hint, not proof.
