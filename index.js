const express = require("express");
const app = express();
const port = process.env.PORT || 8080;
const path = require("path");
const { v4: uuidv4 } = require("uuid");
const multer = require("multer");
const methodOverride = require("method-override");
const mongoose = require("mongoose");
const session = require("express-session");
const MongoStoreLib = require("connect-mongo");
const MongoStore = MongoStoreLib.default || MongoStoreLib;
const passport = require("passport");
const LocalStrategy = require("passport-local");
const Post = require("./models/post");
const User = require("./models/user");

const dbUrl = process.env.MONGO_URL || "mongodb://127.0.0.1:27017/blogApp";

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, "uploads/");
    },
    filename: (req, file, cb) => {
        cb(null, uuidv4() + path.extname(file.originalname));
    }
});

const upload = multer({ storage });

const asyncWrap = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
};

const reqLogin = (req, user) => {
    return new Promise((resolve, reject) => {
        req.login(user, (err) => {
            if (err) return reject(err);
            resolve();
        });
    });
};

const authenticateLocal = (req, res, next) => {
    return new Promise((resolve, reject) => {
        passport.authenticate("local", (err, user, info) => {
            if (err) return reject(err);
            if (!user) {
                const authError = new Error(info?.message || "Invalid username or password.");
                authError.status = 401;
                return reject(authError);
            }
            resolve(user);
        })(req, res, next);
    });
};

const isLoggedIn = (req, res, next) => {
    if (!req.isAuthenticated()) {
        req.session.error = "Please log in to continue.";
        return res.redirect("/login");
    }
    next();
};

const isOwner = asyncWrap(async (req, res, next) => {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(404).send("Post not found");
    }

    const post = await Post.findById(id);
    if (!post) {
        return res.status(404).send("Post not found");
    }

    if (!post.author || post.author.toString() !== req.user._id.toString()) {
        req.session.error = "You do not have permission to modify this post.";
        return res.redirect(`/posts/${id}`);
    }

    req.post = post;
    next();
});

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(methodOverride("_method"));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

const store = MongoStore.create({
    mongoUrl: dbUrl,
    touchAfter: 24 * 3600
});

store.on("error", () => {
    console.log("Session store error");
});

app.use(session({
    store,
    secret: process.env.SESSION_SECRET || "dev-secret-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        maxAge: 1000 * 60 * 60 * 24 * 7
    }
}));

app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

app.use((req, res, next) => {
    res.locals.currentUser = req.user;
    res.locals.success = req.session.success || null;
    res.locals.error = req.session.error || null;
    delete req.session.success;
    delete req.session.error;
    next();
});

main().then(() => {
    console.log("connection is succesfull");
}).catch((err) => {
    console.log(err);
});

async function main() {
    await mongoose.connect(dbUrl);
}

app.get("/register", (req, res) => {
    res.render("register.ejs");
});

app.post("/register", asyncWrap(async (req, res) => {
    const { username, email, password } = req.body;
    if (!username || !email || !password) {
        req.session.error = "Username, email, and password are required.";
        return res.redirect("/register");
    }

    const user = new User({ username, email });
    const registeredUser = await User.register(user, password);
    await reqLogin(req, registeredUser);

    req.session.success = "Welcome to PES Blogs.";
    res.redirect("/posts");
}));

app.get("/login", (req, res) => {
    res.render("login.ejs");
});

app.post("/login", asyncWrap(async (req, res, next) => {
    try {
        const user = await authenticateLocal(req, res, next);
        await reqLogin(req, user);
        req.session.success = "Welcome back.";
        res.redirect("/posts");
    } catch (err) {
        if (err.status === 401) {
            req.session.error = err.message;
            return res.redirect("/login");
        }
        throw err;
    }
}));

app.get("/logout", (req, res, next) => {
    req.logout((err) => {
        if (err) return next(err);
        req.session.success = "Logged out successfully.";
        res.redirect("/posts");
    });
});

app.get("/", asyncWrap(async (req, res) => {
    const posts = await Post.find().populate("author", "username");
    res.render("index.ejs", { posts });
}));

app.get("/posts", asyncWrap(async (req, res) => {
    const posts = await Post.find().populate("author", "username");
    res.render("index.ejs", { posts });
}));

app.get("/posts/new", isLoggedIn, (req, res) => {
    res.render("new.ejs");
});

app.post("/posts", isLoggedIn, upload.single("image"), asyncWrap(async (req, res) => {
    const { caption } = req.body;
    if (!caption) {
        req.session.error = "Caption is required.";
        return res.redirect("/posts/new");
    }

    const image = req.file ? `/uploads/${req.file.filename}` : null;

    const newPost = new Post({
        username: req.user.username,
        caption,
        image,
        author: req.user._id
    });

    await newPost.save();
    req.session.success = "Post created successfully.";
    res.redirect("/posts");
}));

app.get("/posts/:id", asyncWrap(async (req, res) => {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(404).send("Post not found");
    }

    const post = await Post.findById(id).populate("author", "username");
    if (!post) {
        return res.status(404).send("Post not found");
    }

    res.render("show.ejs", { post });
}));

app.get("/posts/:id/edit", isLoggedIn, isOwner, asyncWrap(async (req, res) => {
    res.render("edit.ejs", { post: req.post });
}));

app.patch("/posts/:id", isLoggedIn, isOwner, upload.single("image"), asyncWrap(async (req, res) => {
    const { id } = req.params;
    const updateData = {
        caption: req.body.caption
    };

    if (req.file) {
        updateData.image = `/uploads/${req.file.filename}`;
    }

    await Post.findByIdAndUpdate(id, updateData, { runValidators: true });
    req.session.success = "Post updated successfully.";
    res.redirect(`/posts/${id}`);
}));

app.delete("/posts/:id", isLoggedIn, isOwner, asyncWrap(async (req, res) => {
    await Post.findByIdAndDelete(req.params.id);
    req.session.success = "Post deleted successfully.";
    res.redirect("/posts");
}));

app.get("/posts/:id/comments", (req, res) => {
    res.status(501).send("Comments route not implemented yet.");
});

app.use((err, req, res, next) => {
    console.log(err);
    if (err.name === "UserExistsError") {
        req.session.error = "Username already exists.";
        return res.redirect("/register");
    }

    const status = err.status || 500;
    const message = err.message || "Something went wrong.";
    res.status(status).send(message);
});

app.listen(port, () => {
    console.log("port 8080");
});

module.exports = app;