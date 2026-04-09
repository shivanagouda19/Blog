const mongoose = require("mongoose");
const passportLocalMongooseLib = require("passport-local-mongoose");
const passportLocalMongoose = passportLocalMongooseLib.default || passportLocalMongooseLib;

const userSchema = new mongoose.Schema({
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
    }
});

userSchema.plugin(passportLocalMongoose);

const User = mongoose.model("User", userSchema);
module.exports = User;
