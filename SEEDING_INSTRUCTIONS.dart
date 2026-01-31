// Simple seeding via Firebase Admin
// This is a placeholder - user should add data via Firebase Console

/*
 * TO SEED OPPORTUNITIES:
 * 
 * 1. Go to Firebase Console → Firestore
 * 2. Create collection 'scholarships'
 * 3. Add these 3 documents:
 * 
 * Document 1:
 * {
 *   "title": "Google Africa Developer Scholarship",
 *   "organization": "Google",
 *   "description": "Full scholarship for aspiring developers",
 *   "deadline": <Timestamp 30 days from now>,
 *   "thumbnailUrl": "https://images.unsplash.com/photo-1573164713714-d95e436ab8d6?w=400",
 *   "amount": "₦500,000",
 *   "postedAt": <Server timestamp>,
 *   "category": "Technology"
 * }
 * 
 * Document 2:
 * {
 *   "title": "MTN Foundation Science Scholarship",
 *   "organization": "MTN Foundation",
 *   "description": "Scholarship for STEM students",
 *   "deadline": <Timestamp 15 days from now>,
 *   "thumbnailUrl": "https://images.unsplash.com/photo-1532094349884-543bc11b234d?w=400",  
 *   "amount": "₦300,000",
 *   "postedAt": <Server timestamp>,
 *   "category": "Science"
 * }
 * 
 * Document 3:
 * {
 *   "title": "Tony Elumelu Foundation Entrepreneurship",
 *   "organization": "TEF",
 *   "description": "Funding for African entrepreneurs",
 *   "deadline": <Timestamp 45 days from now>,
 *   "thumbnailUrl": "https://images.unsplash.com/photo-1556761175-b413da4baf72?w=400",
 *   "amount": "$5,000",
 *   "postedAt": <Server timestamp>,
 *   "category": "Entrepreneurship"
 * }
 * 
 * TO SEED CAROUSEL (featured_content collection):
 * 
 * Document 1:
 * {
 *   "title": "Find Your Perfect Mentor Today",
 *   "imageUrl": "https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=800",
 *   "isActive": true,
 *   "priority": 1,
 *   "linkType": "internal",
 *   "linkValue": "/mentorship"
 * }
 * 
 * Document 2:
 * {
 *   "title": "Explore Scholarship Opportunities",
 *   "imageUrl": "https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=800",
 *   "isActive": true,
 *   "priority": 2,
 *   "linkType": "internal",
 *   "linkValue": "/scholarship/list"
 * }
 * 
 * Document 3:
 * {
 *   "title": "Join Our Growing Community",
 *   "imageUrl": "https://images.unsplash.com/photo-1511632765486-a01980e01a18?w=800",
 *   "isActive": true,
 *   "priority": 3,
 *   "linkType": "internal",
 *   "linkValue": "/community"
 * }
 * 
 * THEN CREATE COMPOSITE INDEX:
 * Collection: featured_content
 * Fields: isActive (Ascending), priority (Ascending)
 * 
 * FOR GREETING ISSUE:
 * Ensure your user document has a 'firstName' field:
 * users/{uid}:
 * {
 *   "firstName": "YourName",
 *   ...other fields
 * }
 */

void main() {
  print('Please seed data manually via Firebase Console.');
  print('See comments in this file for instructions.');
}
