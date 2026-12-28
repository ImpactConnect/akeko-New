import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../services/syllabus_service.dart';
import '../../theme/app_colors.dart';
import '../../widgets/math_markdown_body.dart';

/// Mobile Spaced-Repetition Flashcard Vault backed by `users/{uid}/flashcards`.
class FlashcardsReviewScreen extends StatefulWidget {
  const FlashcardsReviewScreen({super.key});

  @override
  State<FlashcardsReviewScreen> createState() => _FlashcardsReviewScreenState();
}

class _FlashcardsReviewScreenState extends State<FlashcardsReviewScreen> {
  final SyllabusService _service = SyllabusService();
  String? _selectedDeckId;
  int _cardIdx = 0;
  bool _flipped = false;
  bool _saving = false;

  bool _isDue(Map<String, dynamic> deck) {
    final raw = deck['nextReviewAt'];
    if (raw == null) return true;
    DateTime? parsed;
    if (raw is Timestamp) {
      parsed = raw.toDate();
    } else if (raw is DateTime) {
      parsed = raw;
    } else {
      parsed = DateTime.tryParse(raw.toString());
    }
    if (parsed == null) return true;
    return !parsed.isAfter(DateTime.now());
  }

  Future<void> _rateDeck(String uid, Map<String, dynamic> deck, String rating) async {
    setState(() => _saving = true);
    try {
      await _service.updateFlashcardDeckSchedule(uid, deck['id'].toString(), rating);
      final days = rating == 'easy' ? 7 : rating == 'good' ? 3 : 1;
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Scheduled "${deck['topicTitle'] ?? 'Deck'}" for review in $days day${days == 1 ? '' : 's'}.',
          ),
          backgroundColor: const Color(0xFF059669),
        ),
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _deleteDeck(String uid, String deckId) async {
    await _service.deleteFlashcardDeck(uid, deckId);
    if (mounted) {
      setState(() {
        _selectedDeckId = null;
        _cardIdx = 0;
        _flipped = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    if (uid == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Flashcards Vault')),
        body: const Center(child: Text('Sign in to review your saved flashcards.')),
      );
    }

    return Scaffold(
      backgroundColor: isDark ? AppColors.darkSurface : const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Spaced-Repetition Flashcards'),
        elevation: 0,
      ),
      body: StreamBuilder<List<Map<String, dynamic>>>(
        stream: _service.streamFlashcards(uid),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          final decks = snapshot.data ?? const [];
          if (decks.isEmpty) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(28),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.style_outlined, size: 54, color: Colors.grey.shade400),
                    const SizedBox(height: 12),
                    const Text(
                      'No Flashcard Decks Yet',
                      style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'Take any Topic Mastery Quiz in Syllabus Study Mode and tap "Save Flashcards" to build your spaced-repetition vault.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 13, color: Colors.grey),
                    ),
                  ],
                ),
              ),
            );
          }

          Map<String, dynamic> activeDeck = decks.first;
          if (_selectedDeckId != null) {
            activeDeck = decks.firstWhere(
              (d) => d['id'] == _selectedDeckId,
              orElse: () => decks.first,
            );
          } else {
            final dueDeck = decks.where(_isDue).toList();
            if (dueDeck.isNotEmpty) activeDeck = dueDeck.first;
          }

          final cards = ((activeDeck['cards'] as List<dynamic>?) ?? const [])
              .whereType<Map>()
              .map((m) => Map<String, dynamic>.from(m))
              .toList();
          final safeIdx = cards.isEmpty ? 0 : _cardIdx.clamp(0, cards.length - 1);
          final currentCard = cards.isNotEmpty ? cards[safeIdx] : null;

          return Column(
            children: [
              // Deck selector pills
              SizedBox(
                height: 64,
                child: ListView.separated(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                  scrollDirection: Axis.horizontal,
                  itemCount: decks.length,
                  separatorBuilder: (_, _) => const SizedBox(width: 8),
                  itemBuilder: (_, idx) {
                    final d = decks[idx];
                    final selected = d['id'] == activeDeck['id'];
                    final due = _isDue(d);
                    return ChoiceChip(
                      selected: selected,
                      onSelected: (_) => setState(() {
                        _selectedDeckId = d['id'].toString();
                        _cardIdx = 0;
                        _flipped = false;
                      }),
                      label: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text('${d['topicTitle'] ?? 'Deck'}'),
                          if (due) ...[
                            const SizedBox(width: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                              decoration: BoxDecoration(
                                color: Color(0xFF005A9C),
                                borderRadius: BorderRadius.circular(4),
                              ),
                              child: const Text(
                                'Due',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 12,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    );
                  },
                ),
              ),

              if (currentCard != null)
                Expanded(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              '${activeDeck['subject'] ?? ''} · Card ${safeIdx + 1} of ${cards.length}',
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: Colors.grey,
                              ),
                            ),
                            TextButton.icon(
                              onPressed: () => _deleteDeck(uid, activeDeck['id'].toString()),
                              icon: const Icon(Icons.delete_outline, size: 16, color: Colors.red),
                              label: const Text('Delete', style: TextStyle(color: Colors.red)),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),

                        // Flip Card
                        InkWell(
                          onTap: () => setState(() => _flipped = !_flipped),
                          borderRadius: BorderRadius.circular(18),
                          child: Container(
                            constraints: const BoxConstraints(minHeight: 240),
                            padding: const EdgeInsets.all(20),
                            decoration: BoxDecoration(
                              color: isDark ? const Color(0xFF1E293B) : Colors.white,
                              borderRadius: BorderRadius.circular(18),
                              border: Border.all(
                                color: const Color(0xFF0A66C2).withAlpha(110),
                                width: 1.5,
                              ),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF0A66C2).withAlpha(28),
                                    borderRadius: BorderRadius.circular(20),
                                  ),
                                  child: Text(
                                    _flipped
                                        ? 'ANSWER & EXPLANATION'
                                        : 'QUESTION — TAP TO FLIP',
                                    style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.bold,
                                      color: Color(0xFF0A66C2),
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 16),
                                MathMarkdownBody(
                                  data: _flipped
                                      ? (currentCard['back']?.toString() ?? '')
                                      : (currentCard['front']?.toString() ?? ''),
                                ),
                              ],
                            ),
                          ),
                        ),

                        const SizedBox(height: 14),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            OutlinedButton.icon(
                              onPressed: safeIdx > 0
                                  ? () => setState(() {
                                        _cardIdx = safeIdx - 1;
                                        _flipped = false;
                                      })
                                  : null,
                              icon: const Icon(Icons.chevron_left),
                              label: const Text('Prev'),
                            ),
                            OutlinedButton.icon(
                              onPressed: () => setState(() => _flipped = !_flipped),
                              icon: const Icon(Icons.flip_rounded, size: 18),
                              label: const Text('Flip'),
                            ),
                            OutlinedButton.icon(
                              onPressed: safeIdx < cards.length - 1
                                  ? () => setState(() {
                                        _cardIdx = safeIdx + 1;
                                        _flipped = false;
                                      })
                                  : null,
                              icon: const Icon(Icons.chevron_right),
                              label: const Text('Next'),
                            ),
                          ],
                        ),

                        const SizedBox(height: 20),
                        const Text(
                          'Rate your recall to schedule next review:',
                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: ElevatedButton(
                                onPressed: _saving ? null : () => _rateDeck(uid, activeDeck, 'again'),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: Colors.red.shade600,
                                  foregroundColor: Colors.white,
                                ),
                                child: const Text('Again (1d)'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: ElevatedButton(
                                onPressed: _saving ? null : () => _rateDeck(uid, activeDeck, 'good'),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: Color(0xFF005A9C),
                                  foregroundColor: Colors.white,
                                ),
                                child: const Text('Good (3d)'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: ElevatedButton(
                                onPressed: _saving ? null : () => _rateDeck(uid, activeDeck, 'easy'),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: const Color(0xFF059669),
                                  foregroundColor: Colors.white,
                                ),
                                child: const Text('Easy (7d)'),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}
