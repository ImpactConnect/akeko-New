import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

class InAppBrowserScreen extends StatefulWidget {
  const InAppBrowserScreen({super.key});

  @override
  State<InAppBrowserScreen> createState() => _InAppBrowserScreenState();
}

class _InAppBrowserScreenState extends State<InAppBrowserScreen> {
  late final WebViewController _controller;
  String _title = 'Browser';
  String _initialUrl = '';
  String _currentUrl = '';
  final List<String> _history = [];

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageStarted: (url) {
            setState(() => _currentUrl = url);
          },
          onPageFinished: (url) {
            setState(() {
              _currentUrl = url;
              if (_history.isEmpty || _history.last != url) {
                _history.add(url);
              }
            });
          },
        ),
      );
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final args = (ModalRoute.of(context)?.settings.arguments ?? {}) as Map;
    _title = args['title']?.toString() ?? _title;
    final url = args['url']?.toString() ?? '';
    if (url.isNotEmpty && url != _initialUrl) {
      _initialUrl = url;
      _controller.loadRequest(Uri.parse(url));
    }
  }

  Future<void> _shareCurrent() async {
    if (_currentUrl.isNotEmpty) {
      await Share.share(_currentUrl);
    }
  }

  Future<void> _openExternal() async {
    if (_currentUrl.isEmpty) return;
    final uri = Uri.tryParse(_currentUrl);
    if (uri == null) return;
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  void _showHistory() {
    showModalBottomSheet(
      context: context,
      showDragHandle: true,
      builder: (_) {
        return SafeArea(
          child: ListView.separated(
            padding: const EdgeInsets.all(16),
            itemBuilder: (_, i) {
              final url = _history[_history.length - 1 - i];
              return ListTile(
                leading: const Icon(Icons.history),
                title: Text(url),
                onTap: () {
                  Navigator.pop(context);
                  _controller.loadRequest(Uri.parse(url));
                },
              );
            },
            separatorBuilder: (_, __) => const Divider(height: 1),
            itemCount: _history.length,
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(_title),
        actions: [
          IconButton(
            tooltip: 'Share',
            icon: const Icon(Icons.share_outlined),
            onPressed: _shareCurrent,
          ),
          IconButton(
            tooltip: 'Open in browser',
            icon: const Icon(Icons.open_in_new),
            onPressed: _openExternal,
          ),
          IconButton(
            tooltip: 'History',
            icon: const Icon(Icons.history),
            onPressed: _showHistory,
          ),
        ],
      ),
      body: WebViewWidget(controller: _controller),
      bottomNavigationBar: BottomAppBar(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(
            children: [
              IconButton(
                tooltip: 'Back',
                icon: const Icon(Icons.arrow_back),
                onPressed: () async {
                  if (await _controller.canGoBack()) {
                    await _controller.goBack();
                  }
                },
              ),
              IconButton(
                tooltip: 'Forward',
                icon: const Icon(Icons.arrow_forward),
                onPressed: () async {
                  if (await _controller.canGoForward()) {
                    await _controller.goForward();
                  }
                },
              ),
              IconButton(
                tooltip: 'Reload',
                icon: const Icon(Icons.refresh),
                onPressed: () => _controller.reload(),
              ),
              const Spacer(),
              if (_currentUrl.isNotEmpty)
                Flexible(
                  child: Text(_currentUrl, overflow: TextOverflow.ellipsis),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
