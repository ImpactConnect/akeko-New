import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

class MentorApplicationsView extends StatelessWidget {
  const MentorApplicationsView({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Mentor Applications'),
        backgroundColor: Colors.deepPurple,
      ),
      body: StreamBuilder<QuerySnapshot>(
        stream: FirebaseFirestore.instance
            .collection('mentor_applications')
            .where('status', isEqualTo: 'pending')
            //.orderBy('appliedAt', descending: true) // Create index to enable this
            .snapshots(),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }

          if (snapshot.hasError) {
            return Center(
              child: Text('Error: ${snapshot.error}'),
            );
          }

          if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
            return const Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.inbox, size: 64, color: Colors.grey),
                  SizedBox(height: 16),
                  Text(
                    'No Pending Applications',
                    style: TextStyle(fontSize: 18, color: Colors.grey),
                  ),
                ],
              ),
            );
          }

          final applications = snapshot.data!.docs;

          return ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: applications.length,
            itemBuilder: (context, index) {
              final doc = applications[index];
              final data = doc.data() as Map<String, dynamic>;
              final applicationId = doc.id;

              return Card(
                elevation: 2,
                margin: const EdgeInsets.only(bottom: 16),
                child: InkWell(
                  onTap: () => _viewApplicationDetail(context, applicationId, data),
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Row(
                      children: [
                        // Profile Picture
                        CircleAvatar(
                          radius: 30,
                          backgroundImage: data['profilePicture'] != null
                              ? NetworkImage(data['profilePicture'])
                              : null,
                          child: data['profilePicture'] == null
                              ? const Icon(Icons.person, size: 30)
                              : null,
                        ),
                        const SizedBox(width: 16),
                        // Details
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                data['fullName'] ?? 'No name',
                                style: const TextStyle(
                                  fontSize: 18,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                '${data['careerLevel'] ?? 'N/A'} • ${data['experienceRange'] ?? 'N/A'} years',
                                style: TextStyle(
                                  fontSize: 14,
                                  color: Colors.grey[600],
                                ),
                              ),
                              const SizedBox(height: 4),
                              if (data['expertise'] != null)
                                Wrap(
                                  spacing: 4,
                                  children: (data['expertise'] as List)
                                      .take(3)
                                      .map((skill) => Chip(
                                            label: Text(
                                              skill,
                                              style: const TextStyle(fontSize: 11),
                                            ),
                                            padding: EdgeInsets.zero,
                                            materialTapTargetSize:
                                                MaterialTapTargetSize.shrinkWrap,
                                          ))
                                      .toList(),
                                ),
                            ],
                          ),
                        ),
                        // Quick Actions
                        Column(
                          children: [
                            IconButton(
                              icon: const Icon(Icons.check_circle, color: Colors.green),
                              tooltip: 'Approve',
                              onPressed: () => _approveApplication(context, applicationId, data),
                            ),
                            IconButton(
                              icon: const Icon(Icons.cancel, color: Colors.red),
                              tooltip: 'Reject',
                              onPressed: () => _rejectApplication(context, applicationId),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              );
            },
          );
        },
      ),
    );
  }

  void _viewApplicationDetail(
    BuildContext context,
    String applicationId,
    Map<String, dynamic> data,
  ) {
    showDialog(
      context: context,
      builder: (context) => Dialog(
        child: Container(
          width: MediaQuery.of(context).size.width * 0.8,
          constraints: const BoxConstraints(maxHeight: 600),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                // Header
                Row(
                  children: [
                    if (data['profilePicture'] != null)
                      CircleAvatar(
                        radius: 40,
                        backgroundImage: NetworkImage(data['profilePicture']),
                      )
                    else
                      const CircleAvatar(
                        radius: 40,
                        child: Icon(Icons.person, size: 40),
                      ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            data['fullName'] ?? 'No name',
                            style: const TextStyle(
                              fontSize: 24,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          Text(
                            data['email'] ?? 'No email',
                            style: TextStyle(color: Colors.grey[600]),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close),
                      onPressed: () => Navigator.pop(context),
                    ),
                  ],
                ),
                const Divider(height: 32),
                
                // Personal Info
                _buildSection('Personal Information', [
                  _buildDetailRow('Gender', data['gender']),
                  _buildDetailRow('Date of Birth', data['dateOfBirth']),
                  _buildDetailRow('Career Level', data['careerLevel']),
                ]),
                
                // Professional Info
                _buildSection('Professional Background', [
                  _buildDetailRow('Experience', data['experienceRange']),
                  _buildDetailRow('Qualification', data['qualification']),
                  if (data['professionalBackground'] != null)
                    _buildDetailRow('Background', data['professionalBackground']),
                ]),
                
                // Expertise
                if (data['expertise'] != null)
                  _buildSection('Areas of Expertise', [
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: (data['expertise'] as List)
                          .map((skill) => Chip(label: Text(skill)))
                          .toList(),
                    ),
                  ]),
                
                // Mentorship Focus
                if (data['mentorshipFocus'] != null)
                  _buildSection('Mentorship Focus', [
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: (data['mentorshipFocus'] as List)
                          .map((focus) => Chip(
                                label: Text(focus),
                                backgroundColor: Colors.purple[100],
                              ))
                          .toList(),
                    ),
                  ]),
                
                // Bio
                if (data['bio'] != null)
                  _buildSection('About', [
                    Text(data['bio']),
                  ]),
                
                // Achievements
                if (data['achievements'] != null)
                  _buildSection('Achievements', [
                    Text(data['achievements']),
                  ]),
                
                // LinkedIn
                if (data['linkedIn'] != null)
                  _buildSection('LinkedIn', [
                    InkWell(
                      onTap: () {
                        // TODO: Launch URL
                      },
                      child: Text(
                        data['linkedIn'],
                        style: const TextStyle(
                          color: Colors.blue,
                          decoration: TextDecoration.underline,
                        ),
                      ),
                    ),
                  ]),
                
                // Availability
                _buildSection('Availability', [
                  if (data['availableDays'] != null)
                    _buildDetailRow('Days', (data['availableDays'] as List).join(', ')),
                  _buildDetailRow('Preferred Time', data['preferredTime']),
                ]),
                
                // Communication
                if (data['communicationPreferences'] != null)
                  _buildSection('Communication Preferences', [
                    Text((data['communicationPreferences'] as List).join(', ')),
                  ]),
                
                const SizedBox(height: 24),
                
                // Action Buttons
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    TextButton(
                      onPressed: () => Navigator.pop(context),
                      child: const Text('Close'),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton.icon(
                      onPressed: () {
                        Navigator.pop(context);
                        _rejectApplication(context, applicationId);
                      },
                      icon: const Icon(Icons.cancel, color: Colors.red),
                      label: const Text('Reject'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.red,
                      ),
                    ),
                    const SizedBox(width: 8),
                    ElevatedButton.icon(
                      onPressed: () {
                        Navigator.pop(context);
                        _approveApplication(context, applicationId, data);
                      },
                      icon: const Icon(Icons.check_circle),
                      label: const Text('Approve'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.green,
                        foregroundColor: Colors.white,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSection(String title, List<Widget> children) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.bold,
              color: Colors.deepPurple,
            ),
          ),
          const SizedBox(height: 8),
          ...children,
        ],
      ),
    );
  }

  Widget _buildDetailRow(String label, String? value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 150,
            child: Text(
              '$label:',
              style: const TextStyle(fontWeight: FontWeight.w500),
            ),
          ),
          Expanded(
            child: Text(value ?? 'Not provided'),
          ),
        ],
      ),
    );
  }

  Future<void> _approveApplication(
    BuildContext context,
    String applicationId,
    Map<String, dynamic> data,
  ) async {
    // Show confirmation dialog
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Approve Application?'),
        content: Text(
          'Are you sure you want to approve ${data['fullName']}\'s mentor application?',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, true),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.green),
            child: const Text('Approve'),
          ),
        ],
      ),
    );

    if (confirmed != true) return;

    print('🟢🟢🟢 STARTING APPROVAL PROCESS FOR ${data['fullName']} 🟢🟢🟢');

    try {
      // Perform sequential updates to identify which step fails
      
      // 1. Create mentor document
      print('STEP 1: Creating mentor document...');
      await FirebaseFirestore.instance
          .collection('mentors')
          .doc(applicationId)
          .set({
        ...data,
        'status': 'approved',
        'approvedAt': FieldValue.serverTimestamp(),
        'rating': 5.0,
        'totalReviews': 0,
        'totalMentees': 0,
        'isActive': true,
      });
      print('STEP 1 SUCCESS');

      // 2. Update application status
      print('STEP 2: Updating application status...');
      await FirebaseFirestore.instance
          .collection('mentor_applications')
          .doc(applicationId)
          .update({
        'status': 'approved',
        'reviewedAt': FieldValue.serverTimestamp(),
      });
      print('STEP 2 SUCCESS');

      // 3. Update user role
      print('STEP 3: Updating user role for ${data['userId']}...');
      if (data['userId'] == null) {
        throw Exception('User ID is missing in application data');
      }
      
      await FirebaseFirestore.instance
          .collection('users')
          .doc(data['userId'])
          .update({
        'role': 'mentor',
        'mentorId': applicationId,
      });
      print('STEP 3 SUCCESS');

      if (context.mounted) {
        // Show persistent success dialog
        showDialog(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Success'),
            content: Text('${data['fullName']} has been approved successfully.'),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('OK'),
              ),
            ],
          ),
        );
      }
    } catch (e) {
      print('❌❌❌ APPROVAL FAILED: $e ❌❌❌');
      if (context.mounted) {
        // Show persistent error dialog with full details
        showDialog(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Approval Failed'),
            content: SingleChildScrollView(
              child: Text('Error details:\n$e'),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Close'),
              ),
            ],
          ),
        );
      }
    }
  }

  Future<void> _rejectApplication(
    BuildContext context,
    String applicationId,
  ) async {
    // Show confirmation dialog with reason
    final reasonController = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Reject Application?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('Are you sure you want to reject this application?'),
            const SizedBox(height: 16),
            TextField(
              controller: reasonController,
              decoration: const InputDecoration(
                labelText: 'Reason (optional)',
                hintText: 'Provide feedback to the applicant',
                border: OutlineInputBorder(),
              ),
              maxLines: 3,
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, true),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Reject'),
          ),
        ],
      ),
    );

    if (confirmed != true) return;

    try {
      await FirebaseFirestore.instance
          .collection('mentor_applications')
          .doc(applicationId)
          .update({
        'status': 'rejected',
        'reviewedAt': FieldValue.serverTimestamp(),
        if (reasonController.text.trim().isNotEmpty)
          'rejectionReason': reasonController.text.trim(),
      });

      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Application rejected'),
            backgroundColor: Colors.orange,
          ),
        );
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Failed to reject application: $e'),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }
}
