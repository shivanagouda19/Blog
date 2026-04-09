const likeButtons = document.querySelectorAll(".count");
const deleteForms = document.querySelectorAll(".js-confirm-delete");

likeButtons.forEach((button) => {
    const countSpan = button.querySelector("span");
    let liked = false;

    button.addEventListener("click", () => {
        if (!countSpan) return;

        const current = Number.parseInt(countSpan.textContent, 10) || 0;
        liked = !liked;
        countSpan.textContent = String(liked ? current + 1 : Math.max(current - 1, 0));
        button.classList.toggle("is-active", liked);
        button.setAttribute("aria-pressed", String(liked));
    });
});

deleteForms.forEach((form) => {
    form.addEventListener("submit", (event) => {
        const confirmed = window.confirm("Delete this post permanently?");
        if (!confirmed) {
            event.preventDefault();
        }
    });
});




