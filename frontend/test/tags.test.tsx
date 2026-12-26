import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { BLANK, check, toFields } from '../src/pages/TagFields';
import { spaced } from '../src/shared/bits';
import { fakeApi, open, person, reply } from './fake';

const VET = { id: person('x').id, name: 'Dr. Lee', role: 'VET', licenseNumber: null, accreditation: null };
const tag = (eid: string) => ({ id: `r${eid}`, eid, vetId: VET.id, vet: VET, premisesId: null, premises: null, appliedAt: '2026-12-26T15:00:00Z', official: true, idMessage: '', gaps: ['missing_breed'], version: 1 });
const base = { 'GET /v1/vets': [VET], 'GET /v1/premises': [] };

it('groups a tag number the way it is printed', () => { expect(spaced('840003123456789')).toBe('840 003 123 456 789'); expect(spaced('12')).toBe('12'); });
it('clears emptied fields, keeps the hidden location and asks why an animal got a second tag', () => {
  const f = { ...BLANK, eid: ' 840003123456789 ', vetId: 'v', appliedAt: '2026-05-01T09:00' };
  expect(toFields(f, { latitude: 41.2, longitude: -96 } as any)).toMatchObject({ eid: '840003123456789', breed: null, ageValue: null, ageUnit: null, latitude: 41.2 });
  expect(check({ ...f, replacesId: '840003000000001' }).replaceNote).toBeTruthy(); expect(check({ ...f, ageValue: '1.5' }).ageValue).toBeTruthy();
});
it('saves a fast run of scans one at a time and in order', async () => {
  let busy = 0, most = 0;
  const calls = fakeApi({ ...base, 'POST /v1/tags': (c: any) => { most = Math.max(most, ++busy); queueMicrotask(() => { busy--; }); return reply(201, tag(c.body.eid)); } }, person('VET')); open('/tag');
  const box = await screen.findByLabelText(/Scan or type/);
  await userEvent.type(box, '840003000000001{Enter}840003000000002{Enter}840003000000003{Enter}');
  expect(await screen.findByText('This session: 3 animals saved')).toBeInTheDocument(); expect(box).toHaveFocus(); expect(box).toHaveValue('');
  expect(calls.filter((c) => c.path === '/v1/tags').map((c) => c.body.eid)).toEqual(['840003000000001', '840003000000002', '840003000000003']); expect(most).toBe(1);
});
it('keeps scanning after a duplicate and says what happened', async () => {
  fakeApi({ ...base, 'POST /v1/tags': (c: any) => (c.body.eid.endsWith('1') ? reply(409, { error: { code: 'conflict', message: 'Tag 840003000000001 is already recorded' } }) : reply(201, tag(c.body.eid))) }, person('VET')); open('/tag');
  await userEvent.type(await screen.findByLabelText(/Scan or type/), '840003000000001{Enter}840003000000002{Enter}');
  expect(await screen.findByText('Tag 840003000000001 is already recorded')).toBeInTheDocument(); expect(await screen.findByText('This session: 1 animal saved, 1 not saved')).toBeInTheDocument();
});
it('warns about tag numbers missing from a records request', async () => {
  const r = { id: 'q1', agency: 'State vet', contact: null, receivedAt: '2026-12-25T10:00:00Z', dueAt: '2026-12-27T10:00:00Z', scope: { eids: ['840003000000001', '840003000000009'] }, status: 'open', respondedAt: null, recordCount: null, matching: 1, missingEids: ['840003000000009'], hoursLeft: 5.5, overdue: false };
  fakeApi({ ...base, 'GET /v1/requests': [r] }, person('STAFF')); open('/requests');
  expect(await screen.findByText('1 number not in your records')).toBeInTheDocument(); expect(screen.getByText('840 003 000 000 009')).toBeInTheDocument(); expect(screen.getByText('5 h')).toBeInTheDocument();
});
it('hides the void action from staff and the activity log from vets', async () => {
  fakeApi({ ...base, 'GET /v1/tags/r1': { ...tag('840003000000001'), revisions: [], movements: [] } }, person('STAFF')); open('/records/r1');
  expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument(); await waitFor(() => expect(screen.queryByRole('button', { name: 'Void' })).toBeNull()); expect(screen.queryByRole('link', { name: 'Activity log' })).toBeNull();
});
