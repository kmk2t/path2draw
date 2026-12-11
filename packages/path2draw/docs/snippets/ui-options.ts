import { mountDrawingApp } from "path2draw/ui";

mountDrawingApp(document.querySelector("#app")!, {
  storageKey: "my-drawing", // keeps the drawing in localStorage for the next visit
  onChange: (data) => console.log(JSON.stringify(data).length), // after every change
  lang: "ja", // the words in Japanese
});
