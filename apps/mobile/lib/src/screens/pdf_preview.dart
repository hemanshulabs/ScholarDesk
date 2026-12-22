import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme.dart';

class PdfPreviewScreen extends StatefulWidget {
  const PdfPreviewScreen({super.key, required this.title, required this.load});
  final String title;
  final Future<Uint8List> Function() load;

  @override
  State<PdfPreviewScreen> createState() => _PdfPreviewScreenState();
}

class _PdfPreviewScreenState extends State<PdfPreviewScreen> {
  static const _renderer = MethodChannel('scholardesk/pdf');
  Uint8List? _pdf;
  MemoryImage? _image;
  String? _error;
  int _page = 0;
  int _count = 0;

  @override
  void initState() {
    super.initState();
    _show(0);
  }

  @override
  void dispose() {
    _image?.evict();
    super.dispose();
  }

  Future<void> _show(int index) async {
    _image?.evict();
    setState(() {
      _page = index;
      _image = null;
      _error = null;
    });
    try {
      _pdf ??= await widget.load();
      if (!mounted) return;
      final result = await _renderer.invokeMapMethod<String, dynamic>(
        'render',
        {'bytes': _pdf, 'index': index},
      );
      if (!mounted) return;
      setState(() {
        _count = result!['count'] as int;
        _image = MemoryImage(result['image'] as Uint8List);
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e is PlatformException
              ? 'This page could not be opened. Check that the PDF is readable and unlocked.'
              : 'Unable to load the file. Check your connection or sign in again.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final ready = _image != null || _error != null;
    return Scaffold(
      appBar: AppBar(
        title: Text(
          widget.title,
          style: const TextStyle(fontSize: 16),
          overflow: TextOverflow.ellipsis,
        ),
      ),
      backgroundColor: AppColors.track,
      body: _error != null
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(_error!, textAlign: TextAlign.center),
                    TextButton(
                      onPressed: () => _show(_page),
                      child: const Text('Try again'),
                    ),
                  ],
                ),
              ),
            )
          : _image == null
          ? const Center(child: CircularProgressIndicator())
          : InteractiveViewer(
              key: ValueKey(_page),
              maxScale: 6,
              child: Center(
                child: Image(
                  image: _image!,
                  fit: BoxFit.contain,
                  semanticLabel: 'Page ${_page + 1}',
                ),
              ),
            ),
      bottomNavigationBar: _count == 0
          ? null
          : Material(
              color: AppColors.surface,
              child: SafeArea(
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    IconButton(
                      tooltip: 'Previous page',
                      onPressed: ready && _page > 0
                          ? () => _show(_page - 1)
                          : null,
                      icon: const Icon(Icons.chevron_left),
                    ),
                    Text('Page ${_page + 1} of $_count'),
                    IconButton(
                      tooltip: 'Next page',
                      onPressed: ready && _page + 1 < _count
                          ? () => _show(_page + 1)
                          : null,
                      icon: const Icon(Icons.chevron_right),
                    ),
                  ],
                ),
              ),
            ),
    );
  }
}
