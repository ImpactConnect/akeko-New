import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../services/career_assessment_service.dart';
import '../../widgets/common/toolkits_sheet.dart';

class AssessmentReviewPage extends StatelessWidget {
  final String assessmentId;
  const AssessmentReviewPage({super.key, required this.assessmentId});

  Future<void> _submit(BuildContext context) async {
    final uid = FirebaseAuth.instance.currentUser!.uid;
    await CareerAssessmentService().submit(
      uid: uid,
      assessmentId: assessmentId,
    );
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Assessment submitted for AI analysis.')),
      );
      // Navigate directly to AI Shortlist for next step
      Navigator.pushNamed(
        context,
        AppRoutes.careerShortlist,
        arguments: {'assessmentId': assessmentId},
      );
    }
  }

  String _formatValue(dynamic v) {
    if (v == null) return '—';
    if (v is List) return v.join(', ');
    if (v is Map)
      return v.entries.map((e) => '${e.key}: ${e.value}').join(', ');
    return '$v';
  }

  @override
  Widget build(BuildContext context) {
    final uid = FirebaseAuth.instance.currentUser!.uid;
    final docRef = FirebaseFirestore.instance
        .collection('users')
        .doc(uid)
        .collection('career_assessments')
        .doc(assessmentId);

    return Scaffold(
      appBar: AppBar(title: const Text('Section G — Review & Submission')),
      body: StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
        stream: docRef.snapshots(),
        builder: (context, snap) {
          if (!snap.hasData) {
            return const Center(child: CircularProgressIndicator());
          }
          final data = snap.data!.data() ?? {};
          final display = Map<String, dynamic>.from(data);
          display.remove('uid');
          display.remove('updatedAt');
          display.remove('status');
          final sortedEntries = display.entries.toList()
            ..sort((a, b) => a.key.compareTo(b.key));
          return Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Review your responses',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 12),
                Expanded(
                  child: ListView(
                    children: sortedEntries
                        .map(
                          (e) => Padding(
                            padding: const EdgeInsets.symmetric(vertical: 6),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Expanded(flex: 2, child: Text('${e.key}:')),
                                Expanded(
                                  flex: 3,
                                  child: Text(_formatValue(e.value)),
                                ),
                              ],
                            ),
                          ),
                        )
                        .toList(),
                  ),
                ),
                const SizedBox(height: 80),
              ],
            ),
          );
        },
      ),
      bottomSheet: SafeArea(
        top: false,
        child: Container(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
          decoration: const BoxDecoration(
            boxShadow: [
              BoxShadow(
                blurRadius: 6,
                color: Colors.black12,
                offset: Offset(0, -2),
              ),
            ],
          ),
          child: Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: () {
                    Navigator.pushNamed(
                      context,
                      AppRoutes.careerAssessmentSelfReflection,
                      arguments: {'assessmentId': assessmentId},
                    );
                  },
                  child: const Text('Back'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: ElevatedButton(
                  onPressed: () => _submit(context),
                  child: const Text('Submit for AI Analysis'),
                ),
              ),
            ],
          ),
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}
