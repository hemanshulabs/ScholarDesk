import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

Future<bool> isApiAvailable(String baseUrl) async {
  final base = Uri.tryParse(baseUrl);
  if (base == null ||
      (base.scheme != 'https' && base.scheme != 'http') ||
      base.host.isEmpty) {
    return false;
  }

  try {
    final response = await http
        .get(base.resolve('/api/health'))
        .timeout(const Duration(seconds: 5));
    if (response.statusCode != HttpStatus.ok) return false;

    final body = jsonDecode(response.body);
    return body is Map<String, dynamic> &&
        body['service'] == 'scholardesk-api' &&
        body['status'] == 'ok';
  } on http.ClientException {
    return false;
  } on TimeoutException {
    return false;
  } on FormatException {
    return false;
  }
}
