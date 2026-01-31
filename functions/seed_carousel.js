/**
 * Seed Featured Carousel Demo Data
 * 
 * This script creates 3 demo carousel items in Firestore
 * Run with: node seed_carousel.js
 */

const admin = require('firebase-admin');

// Initialize Firebase Admin
const serviceAccount = require('./akeko-b7b96-firebase-adminsdk-mqukk-7f2cff8af8.json');

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

const demoCarouselItems = [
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

async function seedCarousel() {
    try {
        console.log('🌱 Starting carousel seeding...\n');

        const batch = db.batch();
        const collectionRef = db.collection('featured_content');

        // Delete existing items first
        console.log('🗑️  Clearing existing carousel items...');
        const existingDocs = await collectionRef.get();
        existingDocs.forEach(doc => {
            batch.delete(doc.ref);
        });

        // Add new items
        console.log('➕ Adding demo carousel items...\n');
        demoCarouselItems.forEach((item, index) => {
            const docRef = collectionRef.doc();
            batch.set(docRef, item);
            console.log(`   ${index + 1}. ${item.title}`);
            console.log(`      → ${item.linkValue}`);
            console.log(`      → Priority: ${item.priority}\n`);
        });

        await batch.commit();

        console.log('✅ Successfully seeded 3 carousel items!');
        console.log('\n📝 Next steps:');
        console.log('   1. Create the Firestore composite index:');
        console.log('      Collection: featured_content');
        console.log('      Fields: isActive (ASC), priority (ASC)');
        console.log('   2. Or click the index link from the app error');
        console.log('\n🎉 Demo carousel data is ready!');

        process.exit(0);
    } catch (error) {
        console.error('❌ Error seeding carousel:', error);
        process.exit(1);
    }
}

seedCarousel();
