Implement an invitation form in solution.tsx. Export function Invites with prop
{send:(rows:{email:string;role:"member"|"admin"}[])=>Promise<{duplicate?:string}>}.
Use react-hook-form useForm and useFieldArray. Start with one empty member row.
Each row has controls labelled "Email N" and "Role N", and a button named "Remove N" using current 1-based positions.
Use a select with values member and admin. Add rows with "Add". Keep 1 to 3 rows. Disable Add at 3 and Remove at 1.
Keep values associated with the right row when deleting the middle row.
Submit with "Send". Trim and lowercase addresses. Reject missing or malformed email and case-insensitive duplicates before calling send.
Use role=alert for errors, focus the first invalid input, and keep form data. Disable Send while awaiting.
If response.duplicate matches an email, flag and focus that email. A rejected promise shows a global alert and allows retry.
On success reset to one empty member row and show "Sent" as role=status. Do not rely on browser validation.
