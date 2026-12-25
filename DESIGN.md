# Design

The look is a patch bay: matte neutral surfaces, machined ports, and color that belongs to the cables.
The canvas fills the window. Panels appear when there is something to show in them.

## Color

`src/render/palette.ts` holds every color on the canvas and hands the cable colors to the interface.
`src/ui/ui.css` holds the panel colors. Dark and light were designed separately.

- The interface is neutral gray. Selection is an outline, not another color.
- There are eight cable colors. Tests check their contrast with the table and their distance from each
  other for three kinds of color blindness.
- Ties, ports and text have contrast tests or accessibility checks too. High contrast raises them on
  the canvas as well as in the panels.
- Color never carries meaning alone: port shape shows direction (round takes in, square sends out,
  diamond does both), and the plug at the receiving end is pointed.

## Shape and type

- Corners are 3 or 4 px, 6 px on dialogs and menus. Nodes lie flat, without a shadow.
- Only cables are shaded, because they are round objects. The interface has no gradients, glows or blur.
- The typeface is Archivo, in its narrower width on nodes so that labels fit.
- Panel text starts at 13 px and scales up to 140% in the settings.
- Interface icons are from Lucide, in one size and stroke.

## Motion

Physical movement belongs to cables. A panel or menu takes about 120 to 140 ms to appear. Commands you
repeat from the keyboard don't animate, except where the view travels. Reduced motion follows the
system or the setting: views jump, and layouts change at once.

## Sound

Six short synthesized sounds: plugging in, unplugging, grabbing, fastening, placing and refusing. Each
has its own switch, next to volume and mute. Everything a sound tells you is also visible.

## Words

- Sentence case. No uppercase labels, no em dashes, no filler.
- Name things as people see them: table, cable, plug, port, clip, tie.
- A message says what happened and, if there is a next step, what it is.
