import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/mentor_availability.dart';

class AvailabilityService {
  final CollectionReference _availabilityCollection =
      FirebaseFirestore.instance.collection('mentor_availability');

  /// Set mentor availability for a specific day
  Future<void> setAvailability({
    required String mentorId,
    required String dayOfWeek,
    required String startTime,
    required String endTime,
  }) async {
    try {
      // Check if availability already exists for this day
      final existing = await _availabilityCollection
          .where('mentorId', isEqualTo: mentorId)
          .where('dayOfWeek', isEqualTo: dayOfWeek)
          .limit(1)
          .get();

      final availability = MentorAvailability(
        id: existing.docs.isNotEmpty ? existing.docs.first.id : '',
        mentorId: mentorId,
        dayOfWeek: dayOfWeek,
        startTime: startTime,
        endTime: endTime,
      );

      if (existing.docs.isNotEmpty) {
        // Update existing
        await _availabilityCollection
            .doc(existing.docs.first.id)
            .update(availability.toFirestore());
      } else {
        // Create new
        await _availabilityCollection.add(availability.toFirestore());
      }
    } catch (e) {
      throw Exception('Failed to set availability: $e');
    }
  }

  /// Get mentor's availability for all days
  Stream<List<MentorAvailability>> getMentorAvailability(String mentorId) {
    return _availabilityCollection
        .where('mentorId', isEqualTo: mentorId)
        .where('isActive', isEqualTo: true)
        .snapshots()
        .map((snapshot) => snapshot.docs
            .map((doc) => MentorAvailability.fromFirestore(doc))
            .toList());
  }

  /// Check if mentor is available at a specific time
  Future<bool> isAvailableAt({
    required String mentorId,
    required DateTime dateTime,
  }) async {
    try {
      final dayOfWeek = _getDayOfWeek(dateTime.weekday);
      final timeString = '${dateTime.hour.toString().padLeft(2, '0')}:${dateTime.minute.toString().padLeft(2, '0')}';

      final availabilities = await _availabilityCollection
          .where('mentorId', isEqualTo: mentorId)
          .where('dayOfWeek', isEqualTo: dayOfWeek)
          .where('isActive', isEqualTo: true)
          .get();

      for (var doc in availabilities.docs) {
        final data = doc.data() as Map<String, dynamic>;
        final startTime = data['startTime'] as String;
        final endTime = data['endTime'] as String;

        if (_isTimeInRange(timeString, startTime, endTime)) {
          return true;
        }
      }

      return false;
    } catch (e) {
      print('Error checking availability: $e');
      return false;
    }
  }

  /// Toggle availability on/off
  Future<void> toggleAvailability(String availabilityId, bool isActive) async {
    try {
      await _availabilityCollection.doc(availabilityId).update({
        'isActive': isActive,
        'updatedAt': FieldValue.serverTimestamp(),
      });
    } catch (e) {
      throw Exception('Failed to toggle availability: $e');
    }
  }

  /// Delete availability slot
  Future<void> deleteAvailability(String availabilityId) async {
    try {
      await _availabilityCollection.doc(availabilityId).delete();
    } catch (e) {
      throw Exception('Failed to delete availability: $e');
    }
  }

  // Helper methods
  String _getDayOfWeek(int weekday) {
    const days = [
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
      'sunday',
    ];
    return days[weekday - 1];
  }

  bool _isTimeInRange(String time, String start, String end) {
    final timeParts = time.split(':');
    final startParts = start.split(':');
    final endParts = end.split(':');

    final timeMinutes = int.parse(timeParts[0]) * 60 + int.parse(timeParts[1]);
    final startMinutes = int.parse(startParts[0]) * 60 + int.parse(startParts[1]);
    final endMinutes = int.parse(endParts[0]) * 60 + int.parse(endParts[1]);

    return timeMinutes >= startMinutes && timeMinutes < endMinutes;
  }
}
