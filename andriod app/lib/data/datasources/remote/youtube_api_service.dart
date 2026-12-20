import 'package:dio/dio.dart';
import '../../../core/constants/api_constants.dart';

class YoutubeApiService {
  final Dio dio;

  YoutubeApiService(this.dio);

  Future<List<Map<String, dynamic>>> searchLiveStreams() async {
    final response = await dio.get(
      '${ApiConstants.backendUrl}/live-streams',
      queryParameters: {'query': 'football live stream', 'limit': 10},
    );
    final data = response.data;
    final items = data is Map ? data['response'] : null;
    if (items is! List) {
      throw const FormatException('Live video provider returned an invalid response.');
    }
    return items.whereType<Map>().map((item) {
      final snippet = item['snippet'] is Map ? item['snippet'] as Map : {};
      return <String, dynamic>{'id': item['id'], 'snippet': Map<String, dynamic>.from(snippet)};
    }).toList();
  }
}
