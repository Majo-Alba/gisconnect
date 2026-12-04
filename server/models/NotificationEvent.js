
const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  key: { type: String, unique: true, required: true },
  stage: String,
  orderId: String,
  title: String,
  body: String,
  url: String,
  recipients: [String],
  readBy: [String],
  createdAt: Date,
  expiresAt: Date,
  pushUntil: Date,
  test: Boolean,
  deliveries: [
    {
      _id: false,
      device: String,
      email: String,
      receipt: String,
      state: String, // CREATED | DISPATCHED | RETRY | ACCEPTED | FAILED
      lease: String,
      attempts: Number,
      nextAt: Date,
      leaseUntil: Date,
      acceptedAt: Date,
      receivedAt: Date,
      displayedAt: Date,
      openedAt: Date,
      error: String,
    },
  ],
});

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
schema.index({ recipients: 1, createdAt: -1 });
schema.index({ "deliveries.nextAt": 1, pushUntil: 1 });
schema.index({ pushUntil: 1, "deliveries.state": 1 });

module.exports = mongoose.model("NotificationEvent", schema);



// ----> LAST FUNCTIONAL DEC03/26 @ 18:26 <----




// const mongoose = require('mongoose');
// const schema = new mongoose.Schema({
//  key: {type:String, unique:true, required:true}, stage:String, title:String, body:String,
//  recipients:[String], readBy:[String], createdAt:Date, expiresAt:Date, pushUntil:Date,
//  test:Boolean, deliveries:[{_id:false, device:String, email:String, receipt:String, state:String,
//  lease:String, attempts:Number, nextAt:Date, leaseUntil:Date, acceptedAt:Date, receivedAt:Date, displayedAt:Date, openedAt:Date, error:String}]
// });
// schema.index({expiresAt:1},{expireAfterSeconds:0});
// schema.index({recipients:1,createdAt:-1});
// schema.index({'deliveries.nextAt':1,pushUntil:1});
// module.exports=mongoose.model('NotificationEvent',schema);