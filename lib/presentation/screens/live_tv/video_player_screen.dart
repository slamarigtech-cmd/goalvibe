import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:video_player/video_player.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:youtube_player_flutter/youtube_player_flutter.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/constants/app_colors.dart';
import '../../../domain/entities/live_stream_channel.dart';
import '../../widgets/broadcast_guide_widget.dart';
import '../../widgets/banner_ad_widget.dart';

class VideoPlayerScreen extends StatefulWidget {
  final String? videoId;
  final String? streamUrl;
  final String title;
  final String? matchQuery;
  final List<StreamServer>? servers;

  const VideoPlayerScreen({
    super.key, this.videoId, this.streamUrl, required this.title,
    this.matchQuery, this.servers,
  });

  @override
  State<VideoPlayerScreen> createState() => _VideoPlayerScreenState();
}

class _VideoPlayerScreenState extends State<VideoPlayerScreen> {
  YoutubePlayerController? _youtubeController;
  VideoPlayerController? _nativeController;
  WebViewController? _webController;
  bool _isLoading = true;
  bool _isLandscape = false;
  int _selectedServerIndex = 0;
  late final List<StreamServer> _availableServers;

  @override
  void initState() {
    super.initState();
    _availableServers = _buildServers();
    _loadCurrentServer();
  }

  List<StreamServer> _buildServers() {
    if (widget.servers?.isNotEmpty == true) return List.of(widget.servers!);
    if (widget.streamUrl?.isNotEmpty == true) {
      return [StreamServer(name: 'Direct HLS / MP4', url: widget.streamUrl!),
        const StreamServer(name: 'Broadcast guide', url: 'broadcast-guide')];
    }
    if (widget.videoId?.isNotEmpty == true) {
      return [StreamServer(name: 'YouTube', url: widget.videoId!),
        const StreamServer(name: 'Broadcast guide', url: 'broadcast-guide')];
    }
    if (widget.matchQuery?.isNotEmpty == true) {
      final query = Uri.encodeComponent(widget.matchQuery!);
      final highlights = Uri.encodeComponent('${widget.title} goals highlights');
      return [
        StreamServer(name: 'YouTube search', url: 'https://www.youtube.com/results?search_query=$query'),
        const StreamServer(name: 'Broadcast guide', url: 'broadcast-guide'),
        StreamServer(name: 'Highlights', url: 'https://www.youtube.com/results?search_query=$highlights'),
      ];
    }
    return [const StreamServer(name: 'FIFA+', url: 'https://www.plus.fifa.com'),
      const StreamServer(name: 'Broadcast guide', url: 'broadcast-guide')];
  }

  Future<void> _disposePlayers() async {
    _youtubeController?.dispose();
    _youtubeController = null;
    final previous = _nativeController;
    _nativeController = null;
    await previous?.dispose();
    _webController = null;
  }

  Future<void> _loadCurrentServer() async {
    await _disposePlayers();
    if (!mounted) return;
    final url = _availableServers[_selectedServerIndex].url;
    setState(() => _isLoading = true);
    if (url == 'broadcast-guide') {
      setState(() => _isLoading = false);
      return;
    }

    final parsed = Uri.tryParse(url);
    if (parsed == null || !parsed.hasScheme || !['https', 'http'].contains(parsed.scheme)) {
      setState(() => _isLoading = false);
      return;
    }

    final youtubeId = widget.videoId?.isNotEmpty == true && _selectedServerIndex == 0
        ? widget.videoId : YoutubePlayer.convertUrlToId(url);
    if (youtubeId != null && youtubeId.isNotEmpty) {
      _youtubeController = YoutubePlayerController(
        initialVideoId: youtubeId,
        flags: const YoutubePlayerFlags(autoPlay: true, mute: false, enableCaption: false),
      );
      if (mounted) setState(() => _isLoading = false);
      return;
    }

    final path = parsed.path.toLowerCase();
    final nativeMedia = path.endsWith('.m3u8') || path.endsWith('.mp4') ||
        path.endsWith('.m4v') || path.endsWith('.mov') ||
        ['hls', 'mp4'].contains(parsed.queryParameters['format']?.toLowerCase());
    if (nativeMedia) {
      try {
        final controller = VideoPlayerController.networkUrl(parsed);
        _nativeController = controller;
        await controller.initialize();
        await controller.setLooping(false);
        await controller.play();
        if (mounted) setState(() => _isLoading = false);
      } catch (error) {
        debugPrint('Native stream failed: $error');
        if (mounted) setState(() => _isLoading = false);
      }
      return;
    }

    _webController = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(Colors.black)
      ..setNavigationDelegate(NavigationDelegate(
        onPageStarted: (_) { if (mounted) setState(() => _isLoading = true); },
        onPageFinished: (_) { if (mounted) setState(() => _isLoading = false); },
        onWebResourceError: (_) { if (mounted) setState(() => _isLoading = false); },
        onNavigationRequest: (request) {
          final target = request.url.toLowerCase();
          if (target.startsWith('intent://') || target.startsWith('market://')) {
            return NavigationDecision.prevent;
          }
          return NavigationDecision.navigate;
        },
      ))
      ..loadRequest(parsed);
  }

  Future<void> _toggleLandscape() async {
    _isLandscape = !_isLandscape;
    await SystemChrome.setPreferredOrientations(_isLandscape
        ? [DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight]
        : [DeviceOrientation.portraitUp]);
    if (mounted) setState(() {});
  }

  Future<void> _shareMatch() async {
    final channel = _availableServers[_selectedServerIndex];
    final link = channel.url == 'broadcast-guide' ? 'https://m.livesoccertv.com' : channel.url;
    await SharePlus.instance.share(ShareParams(
      text: '${widget.title}\nWatch via GoalVibe: $link',
      subject: 'GoalVibe • ${widget.title}',
    ));
  }

  Future<void> _shareTo(String target) async {
    final uri = Uri.parse(target);
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } else {
      await _shareMatch();
    }
  }

  Widget _buildVideoSurface() {
    if (_youtubeController != null) {
      return YoutubePlayer(controller: _youtubeController!, showVideoProgressIndicator: true);
    }
    if (_nativeController?.value.isInitialized == true) {
      final aspect = _nativeController!.value.aspectRatio;
      final safeAspect = aspect.isFinite && aspect > 0 ? aspect.clamp(0.5, 2.4).toDouble() : 16 / 9;
      return Center(child: AspectRatio(aspectRatio: safeAspect, child: VideoPlayer(_nativeController!)));
    }
    if (_webController != null) return WebViewWidget(controller: _webController!);
    return const Center(child: Padding(
      padding: EdgeInsets.all(24),
      child: Text('This channel is not currently playable. Try another channel or use the official broadcaster guide.',
        textAlign: TextAlign.center, style: TextStyle(color: Colors.white70)),
    ));
  }

  @override
  void dispose() {
    SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
    _youtubeController?.dispose();
    _nativeController?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final channel = _availableServers[_selectedServerIndex];
    final isGuide = channel.url == 'broadcast-guide';
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: _isLandscape ? null : AppBar(
        backgroundColor: Colors.black,
        title: Text(widget.title, maxLines: 1, overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
        actions: [
          IconButton(icon: const Icon(Icons.share), tooltip: 'Share stream', onPressed: _shareMatch),
          IconButton(icon: const Icon(Icons.screen_rotation), tooltip: 'Landscape', onPressed: _toggleLandscape),
        ],
      ),
      body: SafeArea(child: Column(children: [
        if (!_isLandscape) Container(
          height: 52, color: const Color(0xFF111B32),
          padding: const EdgeInsets.symmetric(horizontal: 10),
          child: Row(children: [
            const Icon(Icons.live_tv, color: AppColors.primary, size: 18),
            const SizedBox(width: 8),
            const Text('CHANNELS', style: TextStyle(color: Colors.white70, fontSize: 10, fontWeight: FontWeight.bold)),
            const SizedBox(width: 10),
            Expanded(child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: _availableServers.length,
              separatorBuilder: (_, __) => const SizedBox(width: 7),
              itemBuilder: (context, index) => Center(child: ChoiceChip(
                label: Text(_availableServers[index].name, style: const TextStyle(fontSize: 11)),
                selected: index == _selectedServerIndex,
                selectedColor: AppColors.primary,
                onSelected: (_) {
                  if (_selectedServerIndex == index) return;
                  setState(() => _selectedServerIndex = index);
                  _loadCurrentServer();
                },
              )),
            )),
          ]),
        ),
        Expanded(child: isGuide
          ? BroadcastGuideWidget(matchTitle: widget.title)
          : Stack(children: [
              Positioned.fill(child: _buildVideoSurface()),
              if (_isLoading) const Center(child: CircularProgressIndicator(color: AppColors.primary)),
              if (_nativeController?.value.isInitialized == true)
                Positioned(left: 12, right: 12, bottom: 12,
                  child: VideoProgressIndicator(_nativeController!, allowScrubbing: true,
                    colors: const VideoProgressColors(playedColor: AppColors.primary))),
              if (_isLandscape) Positioned(top: 8, right: 8,
                child: IconButton.filledTonal(onPressed: _toggleLandscape, icon: const Icon(Icons.screen_rotation))),
            ]),
        ),
        if (!_isLandscape && !isGuide) ...[
          Padding(padding: const EdgeInsets.fromLTRB(14, 8, 14, 4), child: Row(children: [
            Expanded(child: Text(widget.title, maxLines: 1, overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold))),
            IconButton(onPressed: _shareMatch, icon: const Icon(Icons.ios_share, color: AppColors.primary)),
            IconButton(onPressed: _toggleLandscape, icon: const Icon(Icons.fullscreen, color: AppColors.primary)),
          ])),
          Padding(padding: const EdgeInsets.only(bottom: 8), child: Wrap(spacing: 8, children: [
            _socialButton('WhatsApp', Icons.chat,
              'https://wa.me/?text=${Uri.encodeComponent('${widget.title} • ${channel.url}')}'),
            _socialButton('X', Icons.alternate_email,
              'https://twitter.com/intent/tweet?text=${Uri.encodeComponent(widget.title)}&url=${Uri.encodeComponent(channel.url)}'),
            _socialButton('Share', Icons.share, ''),
          ])),
        ],
        if (!_isLandscape) const BannerAdWidget(),
      ])),
    );
  }

  Widget _socialButton(String label, IconData icon, String url) => OutlinedButton.icon(
    onPressed: url.isEmpty ? _shareMatch : () => _shareTo(url),
    icon: Icon(icon, size: 15), label: Text(label, style: const TextStyle(fontSize: 11)),
    style: OutlinedButton.styleFrom(foregroundColor: Colors.white70, side: const BorderSide(color: Colors.white24)),
  );
}
