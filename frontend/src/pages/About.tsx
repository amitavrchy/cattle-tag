import { About } from '../kit/about';
import { APP } from '../types';

export default () => <About app={APP} stack="A React website, a Flutter app for Android and iPhone with its own database on the phone, and a NestJS API on PostgreSQL. All three are tested, including two phones changing the same animal at once."
  what={<p>Vets put official electronic tags on cattle, often where there is no signal. When animal health officials ask for the records, the clinic has 48 hours to answer. This app saves every scan on the phone, sends it later without doubles, and finds the matching records when a request arrives.</p>}
  real={['Tagging without signal, and syncing later', 'Checking tag numbers and finding the same tag twice', 'Showing both versions when two people changed one record', 'The 48-hour request clock, and VET-CVI, CSV and PDF exports']}
  simulated={['Emails. They are written to a log and never sent', 'Payments by clinics. No money moves', 'The clinic, animals and premises in the demo accounts']}
  kept={['Every change to a record is kept in its history', 'Records are voided with a reason, not deleted', 'Each clinic sees only its own records', 'There is no advertising and no tracking']} />;
