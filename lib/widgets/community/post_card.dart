import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:timeago/timeago.dart' as timeago;
import '../../screens/home/post_detail_page.dart';
import '../../services/community_service.dart';
import '../../models/moderation_report_model.dart';
import '../common/report_reason_sheet.dart';

class PostCard extends StatelessWidget {
  final Map<String, dynamic> data;
  final String postId;
  final DocumentReference postRef;
  final bool isLiked;
  final String? currentUserId;
  final VoidCallback onLike;
  final VoidCallback onSave;
  final VoidCallback? onTogglePin; // If provided, shows Pin option

  const PostCard({
    Key? key,
    required this.data,
    required this.postId,
    required this.postRef,
    required this.isLiked,
    required this.currentUserId,
    required this.onLike,
    required this.onSave,
    this.onTogglePin,
  }) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final createdAt = (data['createdAt'] as Timestamp?)?.toDate();
    final authorName = data['authorName'] ?? 'Anonymous';
    final initial = authorName.isNotEmpty ? authorName[0].toUpperCase() : '?';
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final borderColor = isDark
        ? Colors.white.withOpacity(0.1)
        : Colors.grey.shade200;
    final isPinned = data['isPinned'] == true;
    final postType = data['postType'] ?? data['type'];

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: borderColor),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(isDark ? 0.2 : 0.03),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: InkWell(
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => const PostDetailPage(),
              settings: RouteSettings(arguments: postRef),
            ),
          );
        },
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Pinned Indicator
              if (isPinned)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8.0),
                  child: Row(
                    children: [
                      Icon(
                        Icons.push_pin,
                        size: 16,
                        color: Theme.of(context).primaryColor,
                      ),
                      const SizedBox(width: 4),
                      Text(
                        'Pinned',
                        style: TextStyle(
                          color: Theme.of(context).primaryColor,
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ],
                  ),
                ),

              // Author Row
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Fetch author's data (photo & role)
                  Expanded(
                    child: StreamBuilder<DocumentSnapshot>(
                      stream: data['authorId'] != null
                          ? FirebaseFirestore.instance
                                .collection('users')
                                .doc(data['authorId'])
                                .snapshots()
                          : null,
                      builder: (context, snapshot) {
                        final authorData =
                            snapshot.data?.data() as Map<String, dynamic>?;
                        final photoUrl = authorData?['photoUrl'] as String?;
                        final role =
                            authorData?['role'] as String? ??
                            'student'; // Default to student
                        final roleColor = _getRoleColor(role);

                        return Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            CircleAvatar(
                              radius: 20,
                              backgroundColor: Colors.blue.shade100,
                              backgroundImage: photoUrl != null
                                  ? NetworkImage(photoUrl)
                                  : null,
                              child: photoUrl == null
                                  ? Text(
                                      initial,
                                      style: TextStyle(
                                        color: Colors.blue.shade800,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    )
                                  : null,
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Flexible(
                                        child: Text(
                                          authorName,
                                          style: const TextStyle(
                                            fontWeight: FontWeight.bold,
                                            fontSize: 15,
                                          ),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 6,
                                          vertical: 2,
                                        ),
                                        decoration: BoxDecoration(
                                          color: roleColor.withOpacity(0.1),
                                          borderRadius: BorderRadius.circular(
                                            4,
                                          ),
                                          border: Border.all(
                                            color: roleColor.withOpacity(0.5),
                                            width: 0.5,
                                          ),
                                        ),
                                        child: Text(
                                          role.toUpperCase(),
                                          style: TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.bold,
                                            color: roleColor,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  Text(
                                    createdAt != null
                                        ? timeago.format(createdAt)
                                        : 'Just now',
                                    style: TextStyle(
                                      color: Colors.grey[600],
                                      fontSize: 12,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        );
                      },
                    ),
                  ),
                  if (data['category'] != null &&
                      data['category'].toString().toLowerCase() != 'motivation')
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: Theme.of(context).primaryColor.withOpacity(0.1),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        data['category'],
                        style: TextStyle(
                          color: Theme.of(context).primaryColor,
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  const SizedBox(width: 8),
                  PopupMenuButton<String>(
                    icon: const Icon(Icons.more_horiz),
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(),
                    onSelected: (value) {
                      if (value == 'pin') onTogglePin?.call();
                      if (value == 'report') _reportPost(context);
                    },
                    itemBuilder: (context) => [
                      if (onTogglePin != null)
                        PopupMenuItem(
                          value: 'pin',
                          child: Row(
                            children: [
                              Icon(
                                isPinned
                                    ? Icons.push_pin_outlined
                                    : Icons.push_pin,
                                size: 20,
                                color: Colors.grey[700],
                              ),
                              const SizedBox(width: 8),
                              Text(isPinned ? 'Unpin Post' : 'Pin Post'),
                            ],
                          ),
                        ),
                      PopupMenuItem(
                        value: 'report',
                        child: Row(
                          children: [
                            const Icon(Icons.flag, size: 20, color: Colors.red),
                            const SizedBox(width: 8),
                            const Text(
                              'Report',
                              style: TextStyle(color: Colors.red),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ],
              ),

              const SizedBox(height: 12),

              // Content based on type
              if (postType == 'article') ...[
                Text(
                  data['articleTitle'] ?? 'Untitled',
                  style: const TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w800, // Bolder
                    letterSpacing: 0.5,
                  ),
                ),
                const SizedBox(height: 12), // More space
              ],

              if (postType == 'poll')
                PollContent(
                  data: data,
                  postId: postId,
                  currentUserId: currentUserId,
                  postRef: postRef,
                )
              else if (postType == 'quiz')
                QuizContent(
                  data: data,
                  postId: postId,
                  currentUserId: currentUserId,
                  postRef: postRef,
                )
              else
                Text(
                  data['text'] ?? '',
                  style: const TextStyle(fontSize: 15, height: 1.4),
                  maxLines: 4,
                  overflow: TextOverflow.ellipsis,
                ),

              if (data['imageUrl'] != null) ...[
                const SizedBox(height: 12),
                ClipRRect(
                  borderRadius: BorderRadius.circular(12),
                  child: Image.network(
                    data['imageUrl'],
                    width: double.infinity,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => Container(
                      height: 200,
                      color: Colors.grey[200],
                      child: const Icon(Icons.broken_image),
                    ),
                  ),
                ),
              ],

              const SizedBox(height: 16),

              // Actions Row
              Row(
                children: [
                  _ActionButton(
                    icon: isLiked ? Icons.favorite : Icons.favorite_border,
                    label: '${data['likeCount'] ?? 0}',
                    color: isLiked ? Colors.red : null,
                    onTap: onLike,
                  ),
                  const SizedBox(width: 24),
                  _ActionButton(
                    icon: Icons.chat_bubble_outline,
                    label: '${data['commentCount'] ?? 0}',
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => const PostDetailPage(),
                          settings: RouteSettings(arguments: postRef),
                        ),
                      );
                    },
                  ),
                  const Spacer(),
                  IconButton(
                    icon: const Icon(Icons.bookmark_border),
                    onPressed: onSave,
                    visualDensity: VisualDensity.compact,
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Color _getRoleColor(String role) {
    switch (role.toLowerCase()) {
      case 'admin':
        return Colors.red;
      case 'mentor':
        return Colors.purple;
      case 'tutor':
        return Colors.green;
      default:
        return Colors.blue;
    }
  }

  void _reportPost(BuildContext context) {
    if (currentUserId == null) return;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => ReportReasonSheet(
        onSubmit: (reason, description) async {
          Navigator.pop(context); // Close sheet
          try {
            final report = ModerationReport(
              id: FirebaseFirestore.instance
                  .collection('moderation_reports')
                  .doc()
                  .id,
              reporterId: currentUserId!,
              reportedId: postId,
              reportedType: 'post',
              reason: reason,
              description: description,
              status: 'pending',
              createdAt: DateTime.now(),
              contentSnapshot: data, // Save snapshot
            );

            await CommunityService().submitReport(report);

            if (context.mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Report submitted. Thank you.')),
              );
            }
          } catch (e) {
            if (context.mounted) {
              ScaffoldMessenger.of(
                context,
              ).showSnackBar(SnackBar(content: Text('Failed to report: $e')));
            }
          }
        },
      ),
    );
  }
}

class _ActionButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color? color;
  final VoidCallback onTap;

  const _ActionButton({
    required this.icon,
    required this.label,
    this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Row(
        children: [
          Icon(icon, size: 20, color: color ?? Colors.grey[600]),
          const SizedBox(width: 6),
          Text(
            label,
            style: TextStyle(
              color: color ?? Colors.grey[600],
              fontWeight: FontWeight.w500,
            ),
          ),
        ],
      ),
    );
  }
}

// Poll Content Widget
class PollContent extends StatefulWidget {
  final Map<String, dynamic> data;
  final String postId;
  final String? currentUserId;
  final DocumentReference postRef;

  const PollContent({
    Key? key,
    required this.data,
    required this.postId,
    required this.currentUserId,
    required this.postRef,
  }) : super(key: key);

  @override
  State<PollContent> createState() => _PollContentState();
}

class _PollContentState extends State<PollContent> {
  String? _userVote;
  bool _hasVoted = false;

  @override
  void initState() {
    super.initState();
    _checkUserVote();
  }

  Future<void> _checkUserVote() async {
    if (widget.currentUserId == null) return;

    try {
      final voteDoc = await widget.postRef
          .collection('pollVotes')
          .doc(widget.currentUserId)
          .get();

      if (voteDoc.exists && mounted) {
        setState(() {
          _userVote = voteDoc.data()?['optionId'];
          _hasVoted = true;
        });
      }
    } catch (e) {
      debugPrint('Error checking vote: $e');
    }
  }

  Future<void> _vote(String optionId) async {
    if (widget.currentUserId == null || _hasVoted) return;

    try {
      await FirebaseFirestore.instance.runTransaction((transaction) async {
        final postSnapshot = await transaction.get(widget.postRef);
        if (!postSnapshot.exists) return;

        final data = postSnapshot.data() as Map<String, dynamic>;
        final options = List<Map<String, dynamic>>.from(
          data['pollOptions'] ?? [],
        );

        // Update vote count
        final optionIndex = options.indexWhere((opt) => opt['id'] == optionId);
        if (optionIndex != -1) {
          options[optionIndex]['votes'] =
              (options[optionIndex]['votes'] ?? 0) + 1;
          transaction.update(widget.postRef, {'pollOptions': options});
        }

        // Record user's vote
        transaction.set(
          widget.postRef.collection('pollVotes').doc(widget.currentUserId),
          {'optionId': optionId, 'votedAt': FieldValue.serverTimestamp()},
        );
      });

      if (mounted) {
        setState(() {
          _userVote = optionId;
          _hasVoted = true;
        });
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Failed to vote: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final pollQuestion = widget.data['pollQuestion'] ?? '';
    final options = List<Map<String, dynamic>>.from(
      widget.data['pollOptions'] ?? [],
    );
    final totalVotes = options.fold<int>(
      0,
      (sum, opt) => sum + ((opt['votes'] ?? 0) as int),
    );

    final expiresAt = widget.data['pollExpiresAt'] as Timestamp?;
    final isExpired =
        expiresAt != null && expiresAt.toDate().isBefore(DateTime.now());

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          pollQuestion,
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 12),
        ...options.map((option) {
          final optionId = option['id'].toString();
          final optionText = option['text'] ?? '';
          final votes = option['votes'] ?? 0;
          final percentage = totalVotes > 0
              ? (votes / totalVotes * 100).toStringAsFixed(0)
              : '0';
          final isUserVote = _userVote == optionId;

          if (_hasVoted || isExpired) {
            // Show results
            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Text(
                          optionText,
                          style: TextStyle(
                            fontWeight: isUserVote
                                ? FontWeight.bold
                                : FontWeight.normal,
                          ),
                        ),
                      ),
                      Text(
                        '$percentage%',
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          color: isUserVote
                              ? Theme.of(context).primaryColor
                              : null,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  LinearProgressIndicator(
                    value: totalVotes > 0 ? votes / totalVotes : 0,
                    backgroundColor: Colors.grey[200],
                    valueColor: AlwaysStoppedAnimation(
                      isUserVote
                          ? Theme.of(context).primaryColor
                          : Colors.grey[400],
                    ),
                  ),
                ],
              ),
            );
          } else {
            // Show voting options
            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              child: OutlinedButton(
                onPressed: () => _vote(optionId),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(double.infinity, 45),
                  alignment: Alignment.centerLeft,
                ),
                child: Text(optionText),
              ),
            );
          }
        }).toList(),
        const SizedBox(height: 8),
        Text(
          '$totalVotes vote${totalVotes != 1 ? 's' : ''}${isExpired ? ' • Ended' : ''}',
          style: TextStyle(fontSize: 12, color: Colors.grey[600]),
        ),
      ],
    );
  }
}

// Quiz Content Widget
class QuizContent extends StatefulWidget {
  final Map<String, dynamic> data;
  final String postId;
  final String? currentUserId;
  final DocumentReference postRef;

  const QuizContent({
    Key? key,
    required this.data,
    required this.postId,
    required this.currentUserId,
    required this.postRef,
  }) : super(key: key);

  @override
  State<QuizContent> createState() => _QuizContentState();
}

class _QuizContentState extends State<QuizContent> {
  String? _selectedAnswer;
  String? _userAnswer;
  bool _hasAnswered = false;

  @override
  void initState() {
    super.initState();
    _checkUserAnswer();
  }

  Future<void> _checkUserAnswer() async {
    if (widget.currentUserId == null) return;

    try {
      final answerDoc = await widget.postRef
          .collection('quizAnswers')
          .doc(widget.currentUserId)
          .get();

      if (answerDoc.exists && mounted) {
        setState(() {
          _userAnswer = answerDoc.data()?['answerId'];
          _selectedAnswer = _userAnswer;
          _hasAnswered = true;
        });
      }
    } catch (e) {
      debugPrint('Error checking answer: $e');
    }
  }

  Future<void> _submitAnswer() async {
    if (widget.currentUserId == null || _selectedAnswer == null || _hasAnswered)
      return;

    try {
      await widget.postRef
          .collection('quizAnswers')
          .doc(widget.currentUserId)
          .set({
            'answerId': _selectedAnswer,
            'answeredAt': FieldValue.serverTimestamp(),
          });

      if (mounted) {
        setState(() {
          _userAnswer = _selectedAnswer;
          _hasAnswered = true;
        });
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Failed to submit: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final quizQuestion = widget.data['quizQuestion'] ?? '';
    final options = List<Map<String, dynamic>>.from(
      widget.data['quizOptions'] ?? [],
    );
    final correctAnswerId = widget.data['correctAnswerId'];
    final explanation = widget.data['quizExplanation'] ?? '';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(Icons.quiz, color: Color(0xFF005A9C), size: 20),
            const SizedBox(width: 8),
            const Text(
              'Quiz',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.bold,
                color: Color(0xFF005A9C),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(
          quizQuestion,
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 12),
        ...options.map((option) {
          final optionId = option['id'].toString();
          final optionText = option['text'] ?? '';
          final isCorrect = optionId == correctAnswerId;
          final isUserAnswer = _userAnswer == optionId;
          final isSelected = _selectedAnswer == optionId;

          Color? backgroundColor;
          Color? borderColor;
          IconData? icon;

          if (_hasAnswered) {
            if (isCorrect) {
              backgroundColor = Colors.green[50];
              borderColor = Colors.green;
              icon = Icons.check_circle;
            } else if (isUserAnswer) {
              backgroundColor = Colors.red[50];
              borderColor = Colors.red;
              icon = Icons.cancel;
            }
          }

          return Container(
            margin: const EdgeInsets.only(bottom: 8),
            decoration: BoxDecoration(
              color: backgroundColor,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(
                color:
                    borderColor ??
                    (isSelected
                        ? Theme.of(context).primaryColor
                        : Colors.grey.shade300),
                width: borderColor != null ? 2 : 1,
              ),
            ),
            child: RadioListTile<String>(
              value: optionId,
              groupValue: _selectedAnswer,
              onChanged: _hasAnswered
                  ? null
                  : (val) => setState(() => _selectedAnswer = val),
              title: Row(
                children: [
                  Expanded(child: Text(optionText)),
                  if (icon != null) Icon(icon, color: borderColor, size: 20),
                ],
              ),
            ),
          );
        }).toList(),

        if (!_hasAnswered)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: _selectedAnswer != null ? _submitAnswer : null,
                child: const Text('Submit Answer'),
              ),
            ),
          ),

        if (_hasAnswered && explanation.isNotEmpty)
          Container(
            margin: const EdgeInsets.only(top: 12),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.blue[50],
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: Colors.blue.withOpacity(0.3)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.lightbulb, color: Color(0xFF005A9C), size: 20),
                    const SizedBox(width: 8),
                    Text(
                      'Explanation',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: Colors.blue[900],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(explanation, style: TextStyle(color: Colors.blue[900])),
              ],
            ),
          ),
      ],
    );
  }
}
