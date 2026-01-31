import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_core/firebase_core.dart';
import 'firebase_options.dart';

/// Seed demo opportunities/scholarships to Firestore
/// Run with: flutter run -t lib/seed_opportunities.dart
void main() async {
  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );

  final db = FirebaseFirestore.instance;
  
  print('🌱 Seeding demo opportunities...\n');

  // Delete existing
  final existing = await db.collection('scholarships').get();
  for (var doc in existing.docs) {
    await doc.reference.delete();
  }
  print('🗑️  Cleared ${existing.docs.length} existing opportunities\n');

  // Create 5 demo opportunities
  final opportunities = [
    {
      'title': 'Google Africa Developer Scholarship',
      'organization': 'Google',
      'description': 'Full scholarship for aspiring developers in Africa',
      'deadline': Timestamp.fromDate(DateTime.now().add(const Duration(days: 30))),
      'thumbnailUrl': 'https://images.unsplash.com/photo-1573164713714-d95e436ab8d6?w=400',
      'amount': '₦500,000',
      'eligibility': ['Undergraduate students', 'Passion for technology'],
      'applicationLink': 'https://developers.google.com/scholarship',
      'postedAt': FieldValue.serverTimestamp(),
      'category': 'Technology',
    },
    {
      'title': 'MTN Foundation Science Scholarship',
      'organization': 'MTN Foundation',
      'description': 'Scholarship for science students pursuing STEM degrees',
      'deadline': Timestamp.fromDate(DateTime.now().add(const Duration(days: 15))),
      'thumbnailUrl': 'https://images.unsplash.com/photo-1532094349884-543bc11b234d?w=400',
      'amount': '₦300,000',
      'eligibility': ['Science students', 'Good academic standing'],
      'applicationLink': 'https://mtnfoundation.org',
      'postedAt': FieldValue.serverTimestamp(),
      'category': 'Science',
    },
    {
      'title': 'Tony Elumelu Foundation Entrepreneurship',
      'organization': 'TEF',
      'description': 'Funding and mentorship for African entrepreneurs',
      'deadline': Timestamp.fromDate(DateTime.now().add(const Duration(days: 45))),
      'thumbnailUrl': 'https://images.unsplash.com/photo-1556761175-b413da4baf72?w=400',
      'amount': '\$5,000',
      'eligibility': ['Business owners', 'Innovative ideas'],
      'applicationLink': 'https://tefconnect.com',
      'postedAt': FieldValue.serverTimestamp(),
      'category': 'Entrepreneurship',
    },
    {
      'title': 'Chevron Nigeria Scholars Program',
      'organization': 'Chevron Nigeria',
      'description': 'Undergraduate scholarship in engineering fields',
      'deadline': Timestamp.fromDate(DateTime.now().add(const Duration(days: 60))),
      'thumbnailUrl': 'https://images.unsplash.com/photo-1581092160562-40aa08e78837?w=400',
      'amount': '₦450,000',
      'eligibility': ['Engineering students', 'Academic excellence'],
      'applicationLink': 'https://chevron.com/nigeria',
      'postedAt': FieldValue.serverTimestamp(),
      'category': 'Engineering',
    },
    {
      'title': 'Shell Nigeria University Scholarship',
      'organization': 'Shell Nigeria',
      'description': 'Financial support for undergraduate students',
      'deadline': Timestamp.fromDate(DateTime.now().add(const Duration(days: 5))),
      'thumbnailUrl': 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=400',
      'amount': '₦400,000',
      'eligibility': ['Nigerian students', 'Financial need'],
      'applicationLink': 'https://shell.com.ng',
      'postedAt': FieldValue.serverTimestamp(),
      'category': 'General',
    },
  ];

  int count = 0;
  for (var opp in opportunities) {
    await db.collection('scholarships').add(opp);
    count++;
    print('   ✅ ${opp['title']}');
    print('      → ${opp['organization']}');
    print('      → Deadline: ${opp['deadline']}');
    print('');
  }

  print('🎉 Successfully seeded $count opportunities!\n');
  print('Hot reload your app to see them in the Opportunities section.');
  
  // Also seed 3 demo carousel items
  print('\n🎨 Seeding carousel items...\n');
  
  final carouselRef = db.collection('featured_content');
  final existingCarousel = await carouselRef.get();
  for (var doc in existingCarousel.docs) {
    await doc.reference.delete();
  }
  
  final carouselItems = [
    {
      'title': 'Find Your Perfect Mentor Today',
      'imageUrl': 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=800&h=400&fit=crop',
      'isActive': true,
      'priority': 1,
      'linkType': 'internal',
      'linkValue': '/mentorship',
      'createdAt': FieldValue.serverTimestamp()
    },
    {
      'title': 'Explore Scholarship Opportunities',
      'imageUrl': 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=800&h=400&fit=crop',
      'isActive': true,
      'priority': 2,
      'linkType': 'internal',
      'linkValue': '/scholarship/list',
      'createdAt': FieldValue.serverTimestamp()
    },
    {
      'title': 'Join Our Growing Community',
      'imageUrl': 'https://images.unsplash.com/photo-1511632765486-a01980e01a18?w=800&h=400&fit=crop',
      'isActive': true,
      'priority': 3,
      'linkType': 'internal',
      'linkValue': '/community',
      'createdAt': FieldValue.serverTimestamp()
    }
  ];
  
  for (var item in carouselItems) {
    await carouselRef.add(item);
    print('   ✅ ${item['title']}');
  }
  
  print('\n✨ All done! Remember to create the composite index for featured_content:');
  print('   Collection: featured_content');
  print('   Fields: isActive (ASC), priority (ASC)');
}
