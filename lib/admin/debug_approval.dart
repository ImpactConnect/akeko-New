import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../firebase_options.dart';

// REPLACING main() for debugging purposes
void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );
  runApp(const DebugApp());
}

class DebugApp extends StatelessWidget {
  const DebugApp({super.key});

  @override
  Widget build(BuildContext context) {
    return const MaterialApp(
      home: DebugHome(),
    );
  }
}

class DebugHome extends StatefulWidget {
  const DebugHome({super.key});

  @override
  State<DebugHome> createState() => _DebugHomeState();
}

class _DebugHomeState extends State<DebugHome> {
  final List<String> _logs = [];
  bool _isRunning = false;

  void _log(String message) {
    print(message); // Output to terminal
    setState(() {
      _logs.add(message); // Output to screen
    });
  }

  Future<void> _runDebug() async {
    setState(() {
      _logs.clear();
      _isRunning = true;
    });

    try {
      _log('🚀 STARTING DEBUG SEQUENCE...');

      // 1. Authenticate
      _log('Login as omotayo.kehinde191@gmail.com...');
      User? user = FirebaseAuth.instance.currentUser;
      
      if (user == null || user.email != 'omotayo.kehinde191@gmail.com') {
        try {
          final cred = await FirebaseAuth.instance.signInWithEmailAndPassword(
            email: 'omotayo.kehinde191@gmail.com',
            password: '07032196863Ty#',
          );
          user = cred.user;
          _log('✅ Logged in as: ${user?.email} (${user?.uid})');
        } catch (e) {
          _log('❌ Login failed: $e');
          return;
        }
      } else {
        _log('✅ Already logged in as: ${user.email}');
      }

      // Check Admin Role
      _log('Checking admin role...');
      final userDoc = await FirebaseFirestore.instance.collection('users').doc(user!.uid).get();
      final role = userDoc.data()?['role'];
      _log('ℹ️ Current Role: $role');
      
      if (role != 'admin') {
        _log('❌ FATAL: Role is not admin!');
        return;
      }

      // 2. Fetch Pending Application
      _log('Fetching one pending application...');
      final querySnapshot = await FirebaseFirestore.instance
          .collection('mentor_applications')
          .where('status', isEqualTo: 'pending')
          .limit(1)
          .get();

      if (querySnapshot.docs.isEmpty) {
        _log('⚠️ No pending applications found to test with.');
        return;
      }

      final doc = querySnapshot.docs.first;
      final data = doc.data();
      final applicationId = doc.id;
      final userId = data['userId'];

      _log('ℹ️ Found Application: ID=$applicationId');
      _log('ℹ️ Applicant User ID: $userId');
      _log('ℹ️ Applicant Name: ${data['fullName']}');

      // 3. Attempt Steps
      
      // STEP 1: Create/Update Mentor
      _log('👉 STEP 1: Writing to mentors collection...');
      try {
        await FirebaseFirestore.instance.collection('mentors').doc(applicationId).set({
          ...data,
          'status': 'approved_debug',
          'debug_timestamp': FieldValue.serverTimestamp(),
        });
        _log('✅ STEP 1 SUCCESS (Mentors write allowed)');
      } catch (e) {
        _log('❌ STEP 1 FAILED: $e');
      }

      // STEP 2: Update Application
      _log('👉 STEP 2: Writing to mentor_applications collection...');
      try {
        await FirebaseFirestore.instance.collection('mentor_applications').doc(applicationId).update({
          'last_debug_check': FieldValue.serverTimestamp(),
        });
        _log('✅ STEP 2 SUCCESS (Application update allowed)');
      } catch (e) {
        _log('❌ STEP 2 FAILED: $e');
      }

      // STEP 3: Update User Role
      _log('👉 STEP 3: Writing to users collection (Target: $userId)...');
      try {
         await FirebaseFirestore.instance.collection('users').doc(userId).update({
          'last_debug_check': FieldValue.serverTimestamp(),
          // Don't actually change role to avoid breaking things if verify fails, 
          // just test write permission with a timestamp
        });
        _log('✅ STEP 3 SUCCESS (User write allowed)');
      } catch (e) {
        _log('❌ STEP 3 FAILED: $e');
      }

      _log('🏁 DEBUG SEQUENCE COMPLETE');

    } catch (e) {
      _log('❌ UNEXPECTED ERROR: $e');
    } finally {
      setState(() {
        _isRunning = false;
      });
    }
  }

  @override
  void initState() {
    super.initState();
    // Auto-run after small delay
    Future.delayed(const Duration(seconds: 2), _runDebug);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Admin Debugger')),
      body: Column(
        children: [
          LinearProgressIndicator(
            value: _isRunning ? null : 0,
            backgroundColor: Colors.grey[200],
          ),
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: _logs.length,
              itemBuilder: (context, index) {
                final log = _logs[index];
                final isError = log.contains('❌') || log.contains('FATAL');
                final isSuccess = log.contains('✅');
                
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Text(
                    log,
                    style: TextStyle(
                      fontFamily: 'monospace',
                      color: isError ? Colors.red : (isSuccess ? Colors.green : Colors.black),
                      fontWeight: isError || isSuccess ? FontWeight.bold : FontWeight.normal,
                    ),
                  ),
                );
              },
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: ElevatedButton(
              onPressed: _isRunning ? null : _runDebug,
              child: const Text('Run Debug Again'),
            ),
          ),
        ],
      ),
    );
  }
}
