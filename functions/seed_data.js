const functions = require('firebase-functions');
const admin = require('firebase-admin');

// Initialize Firebase Admin with application default credentials
// Make sure you're authenticated with: firebase login
// In Cloud Functions, admin.initializeApp() is often called without arguments
// and can be done globally or handled by the runtime.
// The provided change removes the explicit try/catch block for initialization.
// If this is a standalone function file, you might need admin.initializeApp(); here.
// For now, following the provided change which omits it.

exports.seedCarouselData = functions.https.onRequest(async (req, res) => {
    const db = admin.firestore();

    try {
        console.log('🎨 Starting carousel data seeding...');

        const carouselItems = [
            {
                title: 'Find Your Perfect Mentor Today',
                imageUrl: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=800&h=400&fit=crop',
                isActive: true,
                priority: 1,
                linkType: 'internal',
                linkValue: '/mentorship',
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            },
            {
                title: 'Explore Scholarship Opportunities',
                imageUrl: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=800&h=400&fit=crop',
                isActive: true,
                priority: 2,
                linkType: 'internal',
                linkValue: '/scholarship/list',
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            },
            {
                title: 'Join Our Growing Community',
                imageUrl: 'https://images.unsplash.com/photo-1511632765486-a01980e01a18?w=800&h=400&fit=crop',
                isActive: true,
                priority: 3,
                linkType: 'internal',
                linkValue: '/community',
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            }
        ];

        // === SEED CAROUSEL ===
        console.log('🎨 Seeding Featured Carousel...');
        const carouselRef = db.collection('featured_content');

        // Delete existing carousel items
        const existingCarousel = await carouselRef.get();
        console.log(`   🗑️  Deleting ${existingCarousel.docs.length} existing carousel items...`);

        const deletePromises = [];
        existingCarousel.docs.forEach(doc => {
            deletePromises.push(doc.ref.delete());
        });
        await Promise.all(deletePromises);

        // Add new carousel items
        console.log('   ➕ Adding new carousel items...');
        const addPromises = [];
        for (const item of carouselItems) {
            addPromises.push(carouselRef.add(item));
            console.log(`      ✅ ${item.title} (Priority: ${item.priority})`);
        }
        await Promise.all(addPromises);

        console.log('\n✅ SUCCESS! Carousel data seeded successfully!');

        res.json({
            success: true,
            message: 'Carousel data seeded successfully',
            itemsCreated: carouselItems.length,
            nextSteps: [
                'Create Firestore Composite Index: Collection=featured_content, Fields=isActive(ASC)+priority(ASC)',
                'Hot reload your Flutter app',
                'Carousel will appear after index is created'
            ]
        });
    } catch (error) {
        console.error('\n❌ ERROR during seeding:', error);
        res.status(500).json({ error: error.message });
    }
});
