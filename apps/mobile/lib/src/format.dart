String formatInr(num value) {
  final intVal = value.round();
  final neg = intVal < 0;
  final digits = intVal.abs().toString();
  if (digits.length <= 3) return '${neg ? '-' : ''}₹$digits';
  final last3 = digits.substring(digits.length - 3);
  final rest = digits.substring(0, digits.length - 3);
  final buffer = StringBuffer();
  for (var i = 0; i < rest.length; i++) {
    final posFromRight = rest.length - i;
    buffer.write(rest[i]);
    if (posFromRight > 1 && posFromRight % 2 == 1) {
      buffer.write(',');
    }
  }
  return '${neg ? '-' : ''}₹$buffer,$last3';
}

String titleStatus(String raw) {
  final cleaned = raw.replaceAll('_', ' ').trim();
  if (cleaned.isEmpty) return '';
  return cleaned[0].toUpperCase() + cleaned.substring(1);
}
