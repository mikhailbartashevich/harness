Build a controlled segmented view selector in solution.tsx. Export function ViewSwitch with props
{ items: readonly {id:string; label:string; disabled?:boolean}[]; value:string; onChange:(id:string)=>void; dir?:"ltr"|"rtl" }.
Use Rail and Segment from "./kit". No other DOM elements or styling. Rail gets role radiogroup, aria-label View and dir (default ltr).
Use one Segment per item, in input order. Show only its label. Set role radio, aria-checked and native disabled.
Use size 14, gap 4, padding 4 and pill height 32 via kit defaults. Match the design exactly.
Only the enabled selected radio has tabIndex 0. If it is missing or disabled, use the first enabled option as the tab stop.
Clicking an enabled unselected option requests a change. Never request a redundant change or select a disabled item.
Arrow keys wrap past disabled items and move focus plus selection. Reverse horizontal keys in RTL.
Home and End choose the first and last enabled item. Support an empty list. Preserve controlled selection until the parent updates.
