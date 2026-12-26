/// The same checks as backend/src/rules/eid.ts, so the phone can answer without signal. Shared cases are in test/eid_test.dart.
class Eid {
  const Eid(this.number, this.official, this.message);
  final String? number;
  final bool official;
  final String message;
  bool get ok => number != null;
}

/// 9 CFR 86.1: from this date only 840 counts as official on new tags.
const _only840 = '2015-03-11';

/// ISO 11784 stores the animal number in 38 bits, so nothing above this can be a real transponder.
const _max = 274877906943;

/// Accepts what readers and people send: "LA 840 003 123 456 789", "840-003123456789", "840003123456789\r".
Eid parseEid(String raw, [String applied = '9999-12-31']) {
  final text = raw.trim().toUpperCase().replaceFirst(RegExp(r'^(LA|LR|EID|TAG)[\s:]*'), ''), c = text.replaceAll(RegExp(r'[\s.\-_]'), '');
  if (c.startsWith('USA')) return const Eid(null, false, 'USA-prefix numbers are not official on tags applied since March 11, 2015');
  if (!RegExp(r'^\d{15}$').hasMatch(c)) return Eid(null, false, RegExp(r'^\d+$').hasMatch(c) ? 'EID must be 15 digits, this has ${c.length}' : 'EID must be 15 digits');
  final prefix = int.parse(c.substring(0, 3));
  if (int.parse(c.substring(3)) > _max) return const Eid(null, false, 'No transponder can hold this number. Check for a misread digit.');
  if (prefix == 999) return const Eid(null, false, '999 is a test code, not a real tag');
  if (prefix == 840) return Eid(c, true, 'Official US identification number');
  if (prefix >= 900) {
    final old = applied.compareTo(_only840) < 0;
    return Eid(c, old, old ? 'Manufacturer-coded tag, official because it was applied before March 11, 2015' : 'Manufacturer-coded tag. Not official ID for tags applied since March 11, 2015');
  }
  return Eid(c, false, 'Issued outside the US. Keep it in place and check import rules before adding a US tag.');
}

/// Finds every tag number in text saved from a reader, one or more to a line. Keeps the order and drops repeats.
({List<String> found, int unread}) parseMany(String text) {
  final found = <String>[];
  var unread = 0;
  for (final line in text.split(RegExp(r'[\r\n]+'))) {
    if (!line.contains(RegExp(r'\d'))) continue;
    var any = false;
    for (final m in RegExp(r'(?<!\d)(?:\d[ \-]?){14}\d(?!\d)').allMatches(line)) {
      final e = parseEid(m[0]!);
      if (!e.ok) continue;
      any = true;
      if (!found.contains(e.number)) found.add(e.number!);
    }
    if (!any) unread++;
  }
  return (found: found, unread: unread);
}

/// 840 003 123 456 789, as printed on the tag.
String spaced(String eid) => eid.length == 15 ? [for (var i = 0; i < 15; i += 3) eid.substring(i, i + 3)].join(' ') : eid;
