import 'package:cattle_tag/eid.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  // The same cases as the server's own tests.
  test('accepts what readers and people send', () {
    for (final s in ['840003123456789', 'LA 840 003 123 456 789', '840-003123456789', ' 840003123456789\r\n', 'EID: 840003123456789']) {
      expect(parseEid(s).number, '840003123456789', reason: s);
    }
  });
  test('says what is wrong with a bad number', () {
    expect(parseEid('84000312345678').message, contains('this has 14'));
    expect(parseEid('999000000000001').message, contains('test code'));
    expect(parseEid('840274877906944').ok, isFalse, reason: 'more than 38 bits');
    expect(parseEid('840274877906943').ok, isTrue);
    expect(parseEid('USA0001234567').ok, isFalse);
  });
  test('knows which numbers are official', () {
    expect((parseEid('840003123456789').official, parseEid('982000123456789').official, parseEid('124000123456789').official), (true, false, false));
    expect(parseEid('982000123456789', '2015-03-10').official, isTrue);
  });
  test('reads a list saved on a reader', () {
    final r = parseMany('Session 12\nLA 840 003 000 000 001, 2026-12-26 09:14\r\n840003000000002;Angus\n840003000000001\nbad 12345\n\n982 000123456789');
    expect(r.found, ['840003000000001', '840003000000002', '982000123456789']);
    expect(r.unread, 2);
  });
}
