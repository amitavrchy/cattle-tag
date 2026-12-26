# Cattle tag records: rules and market

Checked on December 26, 2026. Prices and product features come from the companies' own pages and can change.

## The short version

- The record-keeping duty covers more than scanning: five years of records, and an answer to officials within 48 hours.
- **Free and cheap tools already cover much of it.** VET-CVI is free, and GlobalVetLink is widely used. A plain "scan and export" app would be hard to sell.
- The gap we can see is at the chute: fast scanning with no signal, a searchable five-year record across every ranch, and an answer to an official request within 48 hours.
- No clinic has been interviewed yet. That would be the first step before turning this into a product.

## What the federal rule says (9 CFR part 86)

| Topic | Rule | What the app does |
|---|---|---|
| Tags | Since November 5, 2024, official tags sold for or put on cattle and bison must be readable by eye and electronically | Checks each number and says if it is official |
| Which cattle | Moving between states: sexually intact cattle 18 months or older, all dairy cattle, and any used for rodeo, shows or exhibitions | Leaves the decision to the vet |
| Numbers | On tags applied since March 11, 2015, manufacturer codes (900 to 998) and "USA" numbers are not official. 840 numbers are | Flags the others |
| Keeping records | Five years for cattle | Never deletes a record. A mistake is voided, with who and why |
| Requests | Records must reach APHIS **within 48 hours of receiving a request**, or sooner in a disease emergency | Runs a 48-hour clock for each request |
| Extra tags | Adding a second official tag needs the date, the reason and both numbers. The reason is not required when an electronic tag is added over an old metal one | Asks for the reason and both numbers |

**When the clock starts.** The 48 hours start when an official asks for records. They do not start when the tag goes in.

The rule does not list breed, sex, age or premises for each tag. Those are on the inspection certificate and make a trace possible. The app shows them as gaps and never blocks a save.

## Getting data to officials

- **VET-CVI** imports animals from an Excel file with nine fixed columns: Backtag, Official ID, Official ID 2, Breed, Sex, Age, Age Unit, Description, DOB. The app makes this file, based on the Nebraska Department of Agriculture's import guide. **It has not been tried in a real VET-CVI account.**
- We found no required federal format for answering a request. The app makes an Excel file, a CSV and a printable PDF.
- The app does not issue certificates of veterinary inspection (CVIs).

## Who else is there

| Product | What it is | Price seen |
|---|---|---|
| VET-CVI | Free CVI app used by many states, including Nebraska | Free |
| GlobalVetLink | Online CVIs and health papers | Starter $0 plus $11.75 per CVI; Advantage $20 plus $8.25 per CVI. Its pages did not agree with each other |
| Vet Sentry, Smart-iCVI | Electronic CVI tools | Not confirmed |
| TagMax, CattleMax, AgriWebb, Pocket CowCard | Herd software for ranchers | Varies; aimed at ranchers, not vet clinics |

## Readers

Many Bluetooth stick readers can act as a keyboard, and the app supports that. It also takes pasted lists and CSV files saved on a reader. Direct Bluetooth connection to a specific model is not built, because each maker uses its own protocol. **No physical reader has been tested.**

A phone camera cannot read the electronic chip. It can only read a printed barcode, and many tags have none.

## Sources

- 9 CFR [86.1](https://www.law.cornell.edu/cfr/text/9/86.1), [86.3](https://www.law.cornell.edu/cfr/text/9/86.3), [86.4](https://www.law.cornell.edu/cfr/text/9/86.4)
- [Final rule, 89 FR 39540, May 9, 2024](https://www.federalregister.gov/documents/2024/05/09/2024-09717/use-of-electronic-identification-eartags-as-official-identification-in-cattle-and-bison)
- Nebraska Department of Agriculture, VET-CVI spreadsheet import guide
