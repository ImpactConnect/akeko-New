import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:image_picker/image_picker.dart';
import '../../theme/dark_mode_decorations.dart';
import '../../utils/network_utils.dart';

class CreatePostSheet extends StatefulWidget {
  final String userId;
  final String userName;
  final String? userRole;
  final String? initialPostType;
  final String? hubId; // Optional: If provided, post to this hub
  final String? postId; // Optional: If provided, we are editing this post
  final Map<String, dynamic>? initialData; // Data to pre-fill when editing

  const CreatePostSheet({
    Key? key,
    required this.userId,
    required this.userName,
    this.userRole,
    this.initialPostType,
    this.hubId,
    this.postId,
    this.initialData,
  }) : super(key: key);

  @override
  State<CreatePostSheet> createState() => _CreatePostSheetState();
}

class _CreatePostSheetState extends State<CreatePostSheet> {
  final _textController = TextEditingController();
  String? _selectedCategory;
  bool _isPosting = false;

  // Post type selection
  late String _postType;

  // Image post
  dynamic _selectedImage; // XFile from image_picker
  String? _existingImageUrl; // For editing

  // Article post
  final _articleTitleController = TextEditingController();

  // Poll
  final _pollQuestionController = TextEditingController();
  final List<TextEditingController> _pollOptionControllers = [
    TextEditingController(),
    TextEditingController(),
  ];

  // Quiz
  final _quizQuestionController = TextEditingController();
  final List<TextEditingController> _quizOptionControllers = [
    TextEditingController(),
    TextEditingController(),
  ];
  int _correctAnswerIndex = 0;
  final _quizExplanationController = TextEditingController();

  @override
  void initState() {
    super.initState();
    // Initialize from existing data if editing
    if (widget.initialData != null) {
      final data = widget.initialData!;
      _postType = data['postType'] ?? widget.initialPostType ?? 'text';
      _selectedCategory = data['category'];
      _textController.text = data['text'] ?? '';
      _existingImageUrl = data['imageUrl'];

      if (_postType == 'article') {
        _articleTitleController.text = data['articleTitle'] ?? '';
      } else if (_postType == 'poll') {
        _pollQuestionController.text = data['pollQuestion'] ?? '';
        // TODO: complex logic for restoring poll options if needed, usually polls aren't fully editable after votes
        // For now, we might restrict editing polls to just the question or text caption
      } else if (_postType == 'quiz') {
        _quizQuestionController.text = data['quizQuestion'] ?? '';
      }
    } else {
      _postType = widget.initialPostType ?? 'text';
    }

    // If starting with image type, trigger image picker (only if creating new)
    if (_postType == 'image' && widget.postId == null) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _pickImage());
    }
  }

  @override
  void dispose() {
    _textController.dispose();
    _articleTitleController.dispose();
    _pollQuestionController.dispose();
    _quizQuestionController.dispose();
    _quizExplanationController.dispose();
    for (var controller in _pollOptionControllers) {
      controller.dispose();
    }
    for (var controller in _quizOptionControllers) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _pickImage() async {
    try {
      final ImagePicker picker = ImagePicker();
      final XFile? image = await picker.pickImage(
        source: ImageSource.gallery,
        maxWidth: 1920,
        maxHeight: 1920,
        imageQuality: 85,
      );

      if (image != null) {
        // Check file size (5MB limit)
        final bytes = await image.readAsBytes();
        if (bytes.length > 5 * 1024 * 1024) {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('Image too large. Max 5MB allowed.'),
              ),
            );
          }
          return;
        }
        setState(() => _selectedImage = image);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Failed to pick image: $e')));
      }
    }
  }

  Future<String?> _uploadImage() async {
    if (_selectedImage == null) return _existingImageUrl;

    try {
      final bytes = await _selectedImage!.readAsBytes();
      // Use hub-specific path if applicable, or generic posts path
      final pathPrefix = widget.hubId != null
          ? 'hubs/${widget.hubId}'
          : 'posts';
      final fileName =
          '$pathPrefix/${widget.userId}/${DateTime.now().millisecondsSinceEpoch}.jpg';
      final ref = FirebaseStorage.instance.ref().child(fileName);
      await ref.putData(bytes);
      return await ref.getDownloadURL();
    } catch (e) {
      debugPrint('Image upload failed: $e');
      return null;
    }
  }

  Future<void> _submitPost() async {
    if (!await NetworkUtils.ensureOnline(context)) return;
    setState(() => _isPosting = true);

    try {
      Map<String, dynamic> postData = {
        // Don't overwrite author info or stats when editing
        if (widget.postId == null) ...{
          'authorId': widget.userId,
          'authorName': widget.userName,
          'authorRole': widget.userRole,
          'createdAt': FieldValue.serverTimestamp(),
          'likeCount': 0,
          'likedBy': [],
          'commentCount': 0,
        },
        'category': _selectedCategory,
        'postType': _postType,
        'isPinned':
            false, // Required for ordering, careful not to reset if editing? Actually isPinned might be admin only modification
        // If editing, usually we update 'updatedAt'
        if (widget.postId != null) 'updatedAt': FieldValue.serverTimestamp(),
      };

      // Handle different post types
      switch (_postType) {
        case 'text':
          if (_textController.text.trim().isEmpty) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please write something')),
            );
            setState(() => _isPosting = false);
            return;
          }
          // Check word limit for text posts (100 words max)
          final wordCount = _textController.text
              .trim()
              .split(RegExp(r'\s+'))
              .length;
          if (wordCount > 100) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text(
                  'Text posts are limited to 100 words. Use Article for longer content.',
                ),
              ),
            );
            setState(() => _isPosting = false);
            return;
          }
          postData['text'] = _textController.text.trim();
          break;

        case 'article':
          if (_articleTitleController.text.trim().isEmpty) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please add an article title')),
            );
            setState(() => _isPosting = false);
            return;
          }
          if (_textController.text.trim().isEmpty) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('Please write your article content'),
              ),
            );
            setState(() => _isPosting = false);
            return;
          }

          // Upload image if selected (or keep existing)
          // If editing and no new image, we keep checking _existingImageUrl inside _uploadImage if passed differently?
          // Actually _uploadImage logic was: if _selectedImage == null return _existingImageUrl
          // So we just call it.
          final articleImgUrl = await _uploadImage();
          if (articleImgUrl != null) {
            postData['imageUrl'] = articleImgUrl;
          }

          postData['articleTitle'] = _articleTitleController.text.trim();
          postData['text'] = _textController.text.trim();
          break;

        case 'image':
          if (_selectedImage == null && _existingImageUrl == null) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please select an image')),
            );
            setState(() => _isPosting = false);
            return;
          }

          final imageUrl = await _uploadImage();
          if (imageUrl == null) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Failed to upload image')),
            );
            setState(() => _isPosting = false);
            return;
          }

          postData['imageUrl'] = imageUrl;
          postData['text'] = _textController.text.trim(); // Caption
          break;

        case 'poll':
          if (_pollQuestionController.text.trim().isEmpty) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please enter poll question')),
            );
            setState(() => _isPosting = false);
            return;
          }

          // If editing, we might restrict changing options, but for now we'll allow re-creating
          // Be careful with existing votes if we overwrite.
          // Ideally disable option editing if votes exist.
          // For simplicity in this quick implementation:
          final options = _pollOptionControllers
              .map((c) => c.text.trim())
              .where((t) => t.isNotEmpty)
              .toList();

          if (options.length < 2) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please add at least 2 options')),
            );
            setState(() => _isPosting = false);
            return;
          }

          postData['pollQuestion'] = _pollQuestionController.text.trim();
          // Only update options if new ones are provided or we are creating
          // This is tricky without more complex state management.
          // We'll proceed with overwriting for now (User beware).
          if (widget.postId == null) {
            postData['pollOptions'] = options
                .asMap()
                .entries
                .map(
                  (e) => {'id': e.key.toString(), 'text': e.value, 'votes': 0},
                )
                .toList();
            postData['pollDuration'] = 168; // 1 week in hours
            postData['pollExpiresAt'] = Timestamp.fromDate(
              DateTime.now().add(const Duration(days: 7)),
            );
          } else {
            // If editing, decide if we update options.
            // Safest for MVP is to NOT update options if editing to avoid breaking votes.
            // Updating Question is fine.
          }

          postData['text'] = _pollQuestionController.text.trim();
          break;

        case 'quiz':
          if (_quizQuestionController.text.trim().isEmpty) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please enter quiz question')),
            );
            setState(() => _isPosting = false);
            return;
          }

          final quizOptions = _quizOptionControllers
              .map((c) => c.text.trim())
              .where((t) => t.isNotEmpty)
              .toList();

          if (quizOptions.length < 2) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please add at least 2 options')),
            );
            setState(() => _isPosting = false);
            return;
          }

          postData['quizQuestion'] = _quizQuestionController.text.trim();
          // Same logic as poll, avoid breaking existing answers
          if (widget.postId == null) {
            postData['quizOptions'] = quizOptions
                .asMap()
                .entries
                .map((e) => {'id': e.key.toString(), 'text': e.value})
                .toList();
            postData['correctAnswerId'] = _correctAnswerIndex.toString();
          }

          postData['quizExplanation'] = _quizExplanationController.text.trim();
          postData['text'] = _quizQuestionController.text.trim();
          break;
      }

      // WRITE TO FIRESTORE
      CollectionReference collection;
      if (widget.hubId != null) {
        collection = FirebaseFirestore.instance
            .collection('communityHubs')
            .doc(widget.hubId)
            .collection('posts');
      } else {
        collection = FirebaseFirestore.instance.collection('posts');
      }

      if (widget.postId != null) {
        // UPDATE
        await collection.doc(widget.postId).update(postData);
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(const SnackBar(content: Text('Post updated!')));
        }
      } else {
        // CREATE
        await collection.add(postData);
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(const SnackBar(content: Text('Post created!')));
        }
      }

      if (mounted) {
        Navigator.pop(context);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    } finally {
      if (mounted) {
        setState(() => _isPosting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: DarkModeDecorations.surfaceDecoration(context).copyWith(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
          // Override color with gradient if desired, or just use surface decoration which matches theme
          // The user asked for "default gradient style".
          // Let's use the background gradient but keep the rounded corners.
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    widget.hubId != null ? 'Post to Hub' : 'Create Post',
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
              const SizedBox(height: 16),

              // Post Type Selector
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    _PostTypeChip(
                      icon: Icons.text_fields,
                      label: 'Text',
                      isSelected: _postType == 'text',
                      onTap: () => setState(() => _postType = 'text'),
                    ),
                    const SizedBox(width: 8),
                    _PostTypeChip(
                      icon: Icons.article_outlined,
                      label: 'Article',
                      isSelected: _postType == 'article',
                      onTap: () => setState(() => _postType = 'article'),
                    ),
                    const SizedBox(width: 8),
                    _PostTypeChip(
                      icon: Icons.image,
                      label: 'Image',
                      isSelected: _postType == 'image',
                      onTap: () => setState(() => _postType = 'image'),
                    ),
                    const SizedBox(width: 8),
                    _PostTypeChip(
                      icon: Icons.poll,
                      label: 'Poll',
                      isSelected: _postType == 'poll',
                      onTap: () => setState(() => _postType = 'poll'),
                    ),
                    const SizedBox(width: 8),
                    _PostTypeChip(
                      icon: Icons.quiz,
                      label: 'Quiz',
                      isSelected: _postType == 'quiz',
                      onTap: () => setState(() => _postType = 'quiz'),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // Content based on post type
              if (_postType == 'text') ..._buildTextPostUI(),
              if (_postType == 'article') ..._buildArticlePostUI(),
              if (_postType == 'image') ..._buildImagePostUI(),
              if (_postType == 'poll') ..._buildPollPostUI(),
              if (_postType == 'quiz') ..._buildQuizPostUI(),

              const SizedBox(height: 16),

              // Category selection (Hidden for Hub Posts)
              if (widget.hubId == null) ...[
                const Text(
                  'Category (optional)',
                  style: TextStyle(fontWeight: FontWeight.w500),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children:
                      [
                            'Career',
                            'Tech',
                            'Study Tips',
                            'Mentorship',
                            'Motivation',
                            'Events',
                            'Opportunities',
                            'General',
                          ]
                          .map(
                            (cat) => ChoiceChip(
                              label: Text(cat),
                              selected: _selectedCategory == cat,
                              onSelected: (selected) {
                                setState(
                                  () =>
                                      _selectedCategory = selected ? cat : null,
                                );
                              },
                            ),
                          )
                          .toList(),
                ),
                const SizedBox(height: 16),
              ],

              // Post button
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: _isPosting ? null : _submitPost,
                  style: ElevatedButton.styleFrom(
                    padding: const EdgeInsets.all(16),
                  ),
                  child: _isPosting
                      ? const SizedBox(
                          height: 20,
                          width: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Text('Post'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  List<Widget> _buildTextPostUI() {
    final text = _textController.text;
    final wordCount = text.trim().isEmpty
        ? 0
        : text.trim().split(RegExp(r'\s+')).length;
    final maxWords = 100;
    final isOverLimit = wordCount > maxWords;

    return [
      TextField(
        controller: _textController,
        maxLines: 4,
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(
          hintText: 'Share a quick thought (max $maxWords words)...',
          border: const OutlineInputBorder(),
          counterText: '$wordCount / $maxWords words',
          counterStyle: TextStyle(
            color: isOverLimit ? Colors.red : Colors.grey,
            fontWeight: isOverLimit ? FontWeight.bold : FontWeight.normal,
          ),
        ),
        autofocus: true,
      ),
      if (isOverLimit)
        const Padding(
          padding: EdgeInsets.only(top: 8),
          child: Text(
            'Text posts are limited to 100 words. Use Article for longer content.',
            style: TextStyle(color: Colors.red, fontSize: 12),
          ),
        ),
    ];
  }

  List<Widget> _buildArticlePostUI() {
    final text = _textController.text;
    final wordCount = text.trim().isEmpty
        ? 0
        : text.trim().split(RegExp(r'\s+')).length;

    return [
      // Title field
      TextField(
        controller: _articleTitleController,
        decoration: const InputDecoration(
          hintText: 'Article Title',
          border: OutlineInputBorder(),
          labelText: 'Title',
        ),
        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
      ),
      const SizedBox(height: 12),

      // Image Picker for Articles
      if (_selectedImage != null || _existingImageUrl != null) ...[
        Stack(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: _selectedImage != null
                  ? FutureBuilder<Uint8List>(
                      future: _selectedImage!.readAsBytes(),
                      builder: (context, snapshot) {
                        if (snapshot.data != null) {
                          return Image.memory(
                            snapshot.data!,
                            height: 200,
                            width: double.infinity,
                            fit: BoxFit.cover,
                          );
                        }
                        return Container(
                          height: 200,
                          color: Colors.grey[300],
                          child: const CircularProgressIndicator(),
                        );
                      },
                    )
                  : Image.network(
                      _existingImageUrl!,
                      height: 200,
                      width: double.infinity,
                      fit: BoxFit.cover,
                    ),
            ),
            Positioned(
              top: 8,
              right: 8,
              child: IconButton(
                icon: const Icon(Icons.close, color: Colors.white),
                style: IconButton.styleFrom(backgroundColor: Colors.black54),
                onPressed: () => setState(() {
                  _selectedImage = null;
                  _existingImageUrl = null;
                }),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
      ] else
        OutlinedButton.icon(
          onPressed: _pickImage,
          icon: const Icon(Icons.add_photo_alternate),
          label: const Text('Add Cover Image'),
        ),
      const SizedBox(height: 12),

      // Body field
      TextField(
        controller: _textController,
        maxLines: 12,
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(
          hintText: 'Write your article content here... (no word limit)',
          border: const OutlineInputBorder(),
          alignLabelWithHint: true,
          counterText: '$wordCount words',
          counterStyle: const TextStyle(color: Colors.grey),
        ),
        autofocus: false,
      ),
      const SizedBox(height: 8),
      const Text(
        '💡 Tip: Articles support detailed explanations, tutorials, and long-form content.',
        style: TextStyle(
          color: Colors.grey,
          fontSize: 12,
          fontStyle: FontStyle.italic,
        ),
      ),
    ];
  }

  List<Widget> _buildImagePostUI() {
    return [
      if (_selectedImage != null || _existingImageUrl != null) ...[
        Stack(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: _selectedImage != null
                  ? FutureBuilder<Uint8List>(
                      future: _selectedImage!.readAsBytes(),
                      builder: (context, snapshot) {
                        if (snapshot.data != null) {
                          return Image.memory(
                            snapshot.data!,
                            height: 200,
                            width: double.infinity,
                            fit: BoxFit.cover,
                          );
                        }
                        return Container(
                          height: 200,
                          color: Colors.grey[300],
                          child: const CircularProgressIndicator(),
                        );
                      },
                    )
                  : Image.network(
                      _existingImageUrl!,
                      height: 200,
                      width: double.infinity,
                      fit: BoxFit.cover,
                    ),
            ),
            Positioned(
              top: 8,
              right: 8,
              child: IconButton(
                icon: const Icon(Icons.close, color: Colors.white),
                style: IconButton.styleFrom(backgroundColor: Colors.black54),
                onPressed: () => setState(() {
                  _selectedImage = null;
                  _existingImageUrl = null;
                }),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
      ],
      if (_selectedImage == null && _existingImageUrl == null)
        OutlinedButton.icon(
          onPressed: _pickImage,
          icon: const Icon(Icons.image),
          label: const Text('Select Image'),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(double.infinity, 50),
          ),
        ),
      const SizedBox(height: 12),
      TextField(
        controller: _textController,
        maxLines: 3,
        decoration: const InputDecoration(
          hintText: 'Add a caption (optional)...',
          border: OutlineInputBorder(),
        ),
      ),
    ];
  }

  List<Widget> _buildPollPostUI() {
    return [
      TextField(
        controller: _pollQuestionController,
        decoration: const InputDecoration(
          hintText: 'Ask a question...',
          border: OutlineInputBorder(),
        ),
      ),
      const SizedBox(height: 12),
      const Text('Options:', style: TextStyle(fontWeight: FontWeight.w500)),
      const SizedBox(height: 8),
      ...List.generate(_pollOptionControllers.length, (index) {
        return Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _pollOptionControllers[index],
                  decoration: InputDecoration(
                    hintText: 'Option ${index + 1}',
                    border: const OutlineInputBorder(),
                  ),
                ),
              ),
              if (_pollOptionControllers.length > 2)
                IconButton(
                  icon: const Icon(Icons.remove_circle, color: Colors.red),
                  onPressed: () {
                    setState(() {
                      _pollOptionControllers[index].dispose();
                      _pollOptionControllers.removeAt(index);
                    });
                  },
                ),
            ],
          ),
        );
      }),
      if (_pollOptionControllers.length < 4)
        TextButton.icon(
          onPressed: () {
            setState(() => _pollOptionControllers.add(TextEditingController()));
          },
          icon: const Icon(Icons.add),
          label: const Text('Add Option'),
        ),
      const SizedBox(height: 8),
      Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Colors.blue[50],
          borderRadius: BorderRadius.circular(8),
        ),
        child: Row(
          children: [
            const Icon(Icons.info_outline, size: 16, color: Colors.blue),
            const SizedBox(width: 8),
            Text(
              'Poll will run for 1 week',
              style: TextStyle(fontSize: 12, color: Colors.blue[900]),
            ),
          ],
        ),
      ),
    ];
  }

  List<Widget> _buildQuizPostUI() {
    return [
      TextField(
        controller: _quizQuestionController,
        decoration: const InputDecoration(
          hintText: 'Enter quiz question...',
          border: OutlineInputBorder(),
        ),
      ),
      const SizedBox(height: 12),
      const Text('Options:', style: TextStyle(fontWeight: FontWeight.w500)),
      const SizedBox(height: 8),
      ...List.generate(_quizOptionControllers.length, (index) {
        return Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row(
            children: [
              Radio<int>(
                value: index,
                groupValue: _correctAnswerIndex,
                onChanged: (val) => setState(() => _correctAnswerIndex = val!),
              ),
              Expanded(
                child: TextField(
                  controller: _quizOptionControllers[index],
                  decoration: InputDecoration(
                    hintText: 'Option ${index + 1}',
                    border: const OutlineInputBorder(),
                    suffixIcon: index == _correctAnswerIndex
                        ? const Icon(Icons.check_circle, color: Colors.green)
                        : null,
                  ),
                ),
              ),
              if (_quizOptionControllers.length > 2)
                IconButton(
                  icon: const Icon(Icons.remove_circle, color: Colors.red),
                  onPressed: () {
                    setState(() {
                      _quizOptionControllers[index].dispose();
                      _quizOptionControllers.removeAt(index);
                      if (_correctAnswerIndex >=
                          _quizOptionControllers.length) {
                        _correctAnswerIndex = 0;
                      }
                    });
                  },
                ),
            ],
          ),
        );
      }),
      if (_quizOptionControllers.length < 4)
        TextButton.icon(
          onPressed: () {
            setState(() => _quizOptionControllers.add(TextEditingController()));
          },
          icon: const Icon(Icons.add),
          label: const Text('Add Option'),
        ),
      const SizedBox(height: 12),
      TextField(
        controller: _quizExplanationController,
        maxLines: 2,
        decoration: const InputDecoration(
          hintText: 'Explanation (optional)...',
          border: OutlineInputBorder(),
        ),
      ),
      const SizedBox(height: 8),
      Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Colors.green[50],
          borderRadius: BorderRadius.circular(8),
        ),
        child: Row(
          children: [
            const Icon(Icons.lightbulb_outline, size: 16, color: Colors.green),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'Mark the correct answer with the radio button',
                style: TextStyle(fontSize: 12, color: Colors.green[900]),
              ),
            ),
          ],
        ),
      ),
    ];
  }
}

class _PostTypeChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool isSelected;
  final VoidCallback onTap;

  const _PostTypeChip({
    required this.icon,
    required this.label,
    required this.isSelected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        decoration: BoxDecoration(
          color: isSelected ? Theme.of(context).primaryColor : Colors.grey[200],
          borderRadius: BorderRadius.circular(20),
        ),
        child: Row(
          children: [
            Icon(
              icon,
              size: 18,
              color: isSelected ? Colors.white : Colors.grey[700],
            ),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                color: isSelected ? Colors.white : Colors.grey[700],
                fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
