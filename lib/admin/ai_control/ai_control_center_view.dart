import 'package:flutter/material.dart';
import '../shared/admin_components.dart';
import '../tutor/core_tutor_ai_settings_view.dart';
import '../tutor/tutor_ai_settings_view.dart';
import '../syllabus/syllabus_ai_settings_view.dart';
import '../exam_prep/exam_prep_ai_settings_view.dart';
import 'other_ai_engines_tab.dart';

/// Unified AI Control Center consolidating all LLM, Voice, Syllabus, Exam,
/// and RAG configurations under one roof.
class AiControlCenterView extends StatefulWidget {
  const AiControlCenterView({super.key});

  @override
  State<AiControlCenterView> createState() => _AiControlCenterViewState();
}

class _AiControlCenterViewState extends State<AiControlCenterView>
    with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 6, vsync: this);
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        AdminPageHeader(
          title: 'AI Control Center',
          subtitle: 'Manage provider keys, model routing, prompts, voice pipelines, and RAG diagnostics',
          bottom: TabBar(
            controller: _tabCtrl,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: const [
              Tab(icon: Icon(Icons.psychology_outlined, size: 17), text: 'Core Tutor AI'),
              Tab(icon: Icon(Icons.record_voice_over_outlined, size: 17), text: 'Voice AI Pipeline'),
              Tab(icon: Icon(Icons.auto_stories_outlined, size: 17), text: 'Syllabus AI'),
              Tab(icon: Icon(Icons.school_outlined, size: 17), text: 'Exam Prep AI'),
              Tab(icon: Icon(Icons.work_outline, size: 17), text: 'Career & Resume AI'),
              Tab(icon: Icon(Icons.hub_outlined, size: 17), text: 'RAG Diagnostics'),
            ],
          ),
        ),
        Expanded(
          child: TabBarView(
            controller: _tabCtrl,
            children: const [
              CoreTutorAISettingsView(),
              TutorAISettingsView(),
              SyllabusAISettingsView(),
              ExamPrepAiConfigTab(),
              OtherAiEnginesTab(),
              ExamPrepRagDiagnosticsTab(),
            ],
          ),
        ),
      ],
    );
  }
}
